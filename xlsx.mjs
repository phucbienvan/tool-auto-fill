const ZIP_END = 0x06054b50;
const ZIP_DIRECTORY_ENTRY = 0x02014b50;
const ZIP_LOCAL_ENTRY = 0x04034b50;
const MAX_XML_BYTES = 64 * 1024 * 1024;
const MS_PER_DAY = 86_400_000;
const DATE_FORMATS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

function openZip(buffer) {
  const view = new DataView(buffer);
  const word = (offset) => view.getUint16(offset, true);
  const dword = (offset) => view.getUint32(offset, true);
  const length = view.byteLength;
  const invalidZip = () => new Error("Tệp không phải là Excel .xlsx hợp lệ hoặc đã bị hỏng.");

  let end = length - 22;
  for (; end >= Math.max(0, length - 65_557); end -= 1) {
    if (dword(end) === ZIP_END && end + 22 + word(end + 20) === length) {
      break;
    }
  }
  if (end < Math.max(0, length - 65_557)) {
    throw invalidZip();
  }

  const entryCount = word(end + 10);
  const directoryStart = dword(end + 16);
  const directoryEnd = directoryStart + dword(end + 12);
  if (word(end + 4) || word(end + 6) || word(end + 8) !== entryCount || directoryEnd > end) {
    throw invalidZip();
  }

  const entries = new Map();
  const textDecoder = new TextDecoder();
  let offset = directoryStart;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > directoryEnd || dword(offset) !== ZIP_DIRECTORY_ENTRY) {
      throw invalidZip();
    }
    const nameLength = word(offset + 28);
    const next = offset + 46 + nameLength + word(offset + 30) + word(offset + 32);
    if (next > directoryEnd) {
      throw invalidZip();
    }
    const name = textDecoder.decode(new Uint8Array(buffer, offset + 46, nameLength));
    entries.set(name, {
      flags: word(offset + 8),
      method: word(offset + 10),
      compressedSize: dword(offset + 20),
      size: dword(offset + 24),
      localOffset: dword(offset + 42),
    });
    offset = next;
  }

  return async function readXml(name) {
    const entry = entries.get(name);
    if (!entry) {
      throw new Error("Tệp Excel thiếu thành phần cần thiết.");
    }
    if (entry.flags & 1 || ![0, 8].includes(entry.method)) {
      throw new Error("Tệp Excel được mã hóa hoặc dùng kiểu nén không được hỗ trợ.");
    }
    if (entry.size > MAX_XML_BYTES) {
      throw new Error("Một phần dữ liệu trong tệp Excel quá lớn để mở trong tiện ích.");
    }

    const { localOffset, compressedSize } = entry;
    if (localOffset + 30 > directoryStart || dword(localOffset) !== ZIP_LOCAL_ENTRY) {
      throw invalidZip();
    }
    const start = localOffset + 30 + word(localOffset + 26) + word(localOffset + 28);
    if (start + compressedSize > directoryStart) {
      throw invalidZip();
    }

    let bytes = new Uint8Array(buffer, start, compressedSize);
    if (entry.method === 8) {
      try {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        const reader = stream.getReader();
        bytes = new Uint8Array(entry.size);
        let written = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          if (written + value.length > bytes.length) {
            await reader.cancel();
            throw invalidZip();
          }
          bytes.set(value, written);
          written += value.length;
        }
        if (written !== bytes.length) {
          throw invalidZip();
        }
      } catch {
        throw new Error("Không giải nén được dữ liệu trong tệp Excel.");
      }
    } else if (bytes.length !== entry.size) {
      throw invalidZip();
    }

    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
    const xml = new TextDecoder(encoding).decode(bytes);
    if (/<!DOCTYPE\b/i.test(xml)) {
      throw new Error("Tệp Excel chứa cấu trúc XML không được hỗ trợ.");
    }
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagNameNS("*", "parsererror").length) {
      throw new Error("Tệp Excel chứa XML không hợp lệ.");
    }
    return doc.documentElement;
  };
}

function children(node, name) {
  return Array.from(node?.children ?? []).filter((child) => child.localName === name);
}

function child(node, name) {
  return children(node, name)[0];
}

async function readRelationships(readXml, part) {
  const slash = part.lastIndexOf("/") + 1;
  const path = `${part.slice(0, slash)}_rels/${part.slice(slash)}.rels`;
  const root = await readXml(path);
  const base = new URL(`https://xlsx.invalid/${part}`);
  return children(root, "Relationship")
    .filter((rel) => rel.getAttribute("TargetMode") !== "External")
    .map((rel) => {
      const target = new URL(rel.getAttribute("Target"), base);
      return {
        id: rel.getAttribute("Id"),
        type: rel.getAttribute("Type")?.split("/").pop(),
        part: target.origin === base.origin ? decodeURIComponent(target.pathname.slice(1)) : "",
      };
    });
}

function decodeString(value) {
  return value.replace(/_x([\da-f]{4})_/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function readRichText(node) {
  let value = "";
  for (const element of node?.children ?? []) {
    if (element.localName === "t") {
      value += decodeString(element.textContent);
    } else if (element.localName === "r") {
      value += decodeString(child(element, "t")?.textContent ?? "");
    }
  }
  return value;
}

function readStyles(root) {
  const custom = new Map(children(child(root, "numFmts"), "numFmt").map((format) => [
    Number(format.getAttribute("numFmtId")), format.getAttribute("formatCode") ?? "",
  ]));

  return children(child(root, "cellXfs"), "xf").map((style) => {
    const id = Number(style.getAttribute("numFmtId"));
    const format = (custom.get(id) ?? "").replace(/"[^"]*"|\\.|_.|\*.|\[[^\]]*\]/g, "").split(";")[0];
    return {
      date: DATE_FORMATS.has(id) || /[dy]/i.test(format) || (/m/i.test(format) && !/[hs]/i.test(format)),
      digits: /^0+$/.test(format) ? format.length : 0,
    };
  });
}

function excelDate(value, date1904) {
  const day = Math.floor(value);
  if (day < 0 || day > 2_958_465) {
    return value;
  }
  if (!date1904 && day === 60) {
    return "1900-02-29";
  }
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
  const daysSinceEpoch = date1904 || day < 60 ? day : day - 1;
  const date = new Date(epoch + daysSinceEpoch * MS_PER_DAY);
  return date.getUTCFullYear() < 10_000 ? date.toISOString().slice(0, 10) : value;
}

function columnIndex(reference) {
  const letters = /^[A-Z]{1,3}(?=[1-9]\d*$)/i.exec(reference)?.[0];
  if (!letters) {
    throw new Error("Tệp Excel có địa chỉ ô không hợp lệ.");
  }
  let column = 0;
  for (const letter of letters.toUpperCase()) {
    column = column * 26 + letter.charCodeAt(0) - 64;
  }
  if (column > 16_384) {
    throw new Error("Tệp Excel có địa chỉ cột không hợp lệ.");
  }
  return column - 1;
}

function readRows(root, sharedStrings, styles, date1904) {
  function readValue(cell) {
    const type = cell.getAttribute("t");
    const raw = child(cell, "v")?.textContent ?? "";
    if (type === "inlineStr") {
      return readRichText(child(cell, "is"));
    }
    if (type === "s" && raw !== "") {
      const value = sharedStrings[Number(raw)];
      if (value === undefined) {
        throw new Error("Tệp Excel có giá trị văn bản bị thiếu.");
      }
      return value;
    }
    if (type === "d") {
      return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    }
    if (raw === "" || type === "e") {
      return "";
    }
    if (type === "str") {
      return decodeString(raw);
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      return raw;
    }

    const style = styles[Number(cell.getAttribute("s"))];
    if (style?.date) {
      return excelDate(value, date1904);
    }
    if (style?.digits > 1 && Number.isSafeInteger(value) && value >= 0) {
      return String(value).padStart(style.digits, "0");
    }
    return value;
  }

  const rows = [];
  for (const row of children(child(root, "sheetData"), "row")) {
    const rowNumber = Number(row.getAttribute("r") ?? rows.length + 1);
    if (!Number.isInteger(rowNumber) || rowNumber < 1 || rowNumber > 1_048_576) {
      throw new Error("Tệp Excel có số dòng không hợp lệ.");
    }
    const values = [];
    for (const cell of children(row, "c")) {
      const reference = cell.getAttribute("r");
      const index = reference ? columnIndex(reference) : values.length;
      while (values.length < index) {
        values.push("");
      }
      values[index] = readValue(cell);
    }
    while (rows.length < rowNumber - 1) {
      rows.push([]);
    }
    rows[rowNumber - 1] = values;
  }
  return rows;
}

export async function readWorkbook(arrayBuffer) {
  const readXml = openZip(arrayBuffer);
  const rootRels = await readRelationships(readXml, "");
  const part = rootRels.find((rel) => rel.type === "officeDocument")?.part;
  if (!part) {
    throw new Error("Tệp không chứa sổ làm việc Excel.");
  }
  const [workbook, relationships] = await Promise.all([readXml(part), readRelationships(readXml, part)]);
  if (workbook.localName !== "workbook") {
    throw new Error("Tệp không chứa sổ làm việc Excel.");
  }

  const sharedPart = relationships.find((rel) => rel.type === "sharedStrings")?.part;
  const stylesPart = relationships.find((rel) => rel.type === "styles")?.part;
  const [sharedRoot, stylesRoot] = await Promise.all([
    sharedPart ? readXml(sharedPart) : null,
    stylesPart ? readXml(stylesPart) : null,
  ]);
  const sharedStrings = children(sharedRoot, "si").map(readRichText);
  const styles = readStyles(stylesRoot);
  const date1904 = ["1", "true"].includes(child(workbook, "workbookPr")?.getAttribute("date1904"));
  const sheets = [];

  for (const sheet of children(child(workbook, "sheets"), "sheet")) {
    const id = Array.from(sheet.attributes).find((attr) => attr.localName === "id")?.value;
    const relationship = relationships.find((rel) => rel.id === id);
    if (relationship?.type === "worksheet") {
      sheets.push({
        name: sheet.getAttribute("name") ?? "",
        rows: readRows(await readXml(relationship.part), sharedStrings, styles, date1904),
      });
    }
  }
  if (!sheets.length) {
    throw new Error("Tệp Excel không có trang tính.");
  }
  return sheets;
}
