function detectSeparator(source) {
  const separators = [",", ";", "\t"];
  const counts = new Map(separators.map((separator) => [separator, 0]));
  let inQuotes = false;
  let recordStart = 0;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (character === '"') {
      if (inQuotes && source[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (inQuotes) {
      continue;
    }

    if (character === "\r" || character === "\n") {
      if (index > recordStart) {
        break;
      }
      recordStart = index + 1;
    } else if (counts.has(character)) {
      counts.set(character, counts.get(character) + 1);
    }
  }

  return separators.reduce((best, separator) =>
    counts.get(separator) > counts.get(best) ? separator : best
  );
}

export function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, "");
  const separator = detectSeparator(source);
  const rows = [];
  let headers;
  let fields = [];
  let value = "";
  let state = "unquoted";
  let line = 1;
  let recordLine = 1;

  function finishRecord() {
    if (!headers) {
      headers = fields.map((field) => field.trim());
      const blankColumn = headers.indexOf("");
      if (blankColumn !== -1) {
        throw new Error(`Tiêu đề cột ${blankColumn + 1} đang để trống.`);
      }

      const seen = new Set();
      for (const header of headers) {
        if (seen.has(header)) {
          throw new Error(`Tiêu đề cột “${header}” bị trùng.`);
        }
        seen.add(header);
      }
    } else {
      if (fields.length !== headers.length) {
        throw new Error(
          `Dòng ${recordLine} có ${fields.length} cột, cần ${headers.length} cột.`
        );
      }
      rows.push(fields);
    }

    fields = [];
  }

  for (let index = 0; index <= source.length; index += 1) {
    const character = source[index];
    const atEnd = character === undefined;
    const isNewline = character === "\r" || character === "\n";
    const isCrLf = character === "\r" && source[index + 1] === "\n";

    if (state === "quoted") {
      if (atEnd) {
        throw new Error(`Dòng ${recordLine} có ô chưa đóng dấu ngoặc kép.`);
      }
      if (character === '"') {
        if (source[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          state = "closed";
        }
      } else if (isNewline) {
        value += isCrLf ? "\r\n" : character;
        index += Number(isCrLf);
        line += 1;
      } else {
        value += character;
      }
      continue;
    }

    if (character === separator) {
      fields.push(value);
      value = "";
      state = "unquoted";
    } else if (isNewline || atEnd) {
      if (fields.length || value !== "" || state === "closed") {
        fields.push(value);
        finishRecord();
      }
      value = "";
      state = "unquoted";
      index += Number(isCrLf);
      line += 1;
      recordLine = line;
    } else if (state === "closed" || (character === '"' && value !== "")) {
      throw new Error(`Dấu ngoặc kép không hợp lệ ở dòng ${line}.`);
    } else if (character === '"') {
      state = "quoted";
    } else {
      value += character;
    }
  }

  if (!headers) {
    throw new Error("Tệp CSV thiếu hàng tiêu đề.");
  }

  return { headers, rows };
}
