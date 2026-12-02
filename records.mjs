const pairNumbers = Array.from({ length: 6 }, (_, index) => `0${index + 1}`);
const monthHeaders = pairNumbers.map(number => `THÁNG HƯỞNG LIỀN KỀ ${number}`);
const salaryHeaders = pairNumbers.map(number => `SỐ TIỀN TƯƠNG ỨNG ${number}`);

function headerKey(value) {
  return String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "")
    .toLowerCase().replaceAll("đ", "d").trim().replace(/\s+/g, " ");
}

function excelCccd(value) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 && value < 1e12
      ? String(value).padStart(12, "0") : null;
  }
  const text = String(value ?? "").trim();
  return /^\d{12}$/.test(text) ? text : null;
}

function monthText(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const yearFirst = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/.exec(text);
  const yearLast = /^(?:(\d{1,2})[./-])?(\d{1,2})[./-](\d{4})$/.exec(text);
  if (!yearFirst && !yearLast) return null;

  const year = yearFirst ? yearFirst[1] : yearLast[3];
  const month = Number((yearFirst ?? yearLast)[2]);
  const day = Number((yearFirst ? yearFirst[3] : yearLast[1]) ?? 1);
  if (+year === 0 || month < 1 || month > 12 || day < 1) return null;
  const date = new Date(0);
  date.setUTCFullYear(+year, month - 1, day);
  if (date.getUTCMonth() !== month - 1) return null;
  return `${String(month).padStart(2, "0")}/${year}`;
}

function salaryText(value) {
  const text = String(value ?? "").trim();
  const plain = /^\d+$/.test(text);
  const grouped = /^\d{1,3}([., \u00a0\u202f])\d{3}(?:\1\d{3})*$/.test(text);
  if (!plain && !grouped) return null;
  const number = Number(text.replace(/\D/g, ""));
  return Number.isSafeInteger(number) ? String(number) : null;
}

function hasValue(value) {
  return String(value ?? "").trim() !== "";
}

function findColumns(headers) {
  const keys = headers.map(headerKey);
  function uniqueColumn(header) {
    const key = headerKey(header);
    const index = keys.indexOf(key);
    return index === keys.lastIndexOf(key) ? index : -1;
  }
  return {
    cccd: uniqueColumn("SỐ CCCD"),
    months: monthHeaders.map(uniqueColumn),
    salaries: salaryHeaders.map(uniqueColumn),
    fromMonth: uniqueColumn("TỪ THÁNG"),
    toMonth: uniqueColumn("ĐẾN THÁNG"),
    kcnKcx: uniqueColumn("TRONG KCN/KCX")
  };
}

function readRecord(row, columns) {
  const months = columns.months.map(column => monthText(row[column]));
  const salaries = columns.salaries.map(column => salaryText(row[column]));
  const badMonth = months.indexOf(null);
  const badSalary = salaries.indexOf(null);
  if (badMonth >= 0 || badSalary >= 0) {
    return { status: "invalid", column: badMonth >= 0 ? monthHeaders[badMonth] : salaryHeaders[badSalary] };
  }

  const values = { months, salaries };
  if (columns.kcnKcx >= 0 && hasValue(row[columns.kcnKcx])) {
    const kcnKcx = String(row[columns.kcnKcx]).trim();
    if (!["có", "không"].includes(kcnKcx.normalize("NFC").toLocaleLowerCase("vi-VN"))) {
      return { status: "invalid", column: "TRONG KCN/KCX" };
    }
    values.kcnKcx = kcnKcx;
  }
  const from = row[columns.fromMonth];
  const to = row[columns.toMonth];
  let periodWarning = false;
  if (hasValue(from) || hasValue(to)) {
    const fromMonth = monthText(from);
    const toMonth = monthText(to);
    if (fromMonth && toMonth) {
      values.fromMonth = fromMonth;
      values.toMonth = toMonth;
    } else {
      periodWarning = true;
    }
  }
  return { status: "match", values, periodWarning };
}

export function buildRecords(sheets) {
  const records = Object.create(null);
  let schemaFound = false;
  let count = 0;

  for (const { rows } of sheets) {
    const headerRow = rows.findIndex(row => row?.some(hasValue));
    if (headerRow < 0) continue;
    const columns = findColumns(rows[headerRow]);
    const mandatoryColumns = [columns.cccd, ...columns.months, ...columns.salaries];
    if (mandatoryColumns.includes(-1)) continue;

    schemaFound = true;
    for (const row of rows.slice(headerRow + 1)) {
      if (!row) continue;
      const cccd = excelCccd(row[columns.cccd]);
      if (!cccd) continue;
      if (Object.hasOwn(records, cccd)) {
        records[cccd] = { status: "duplicate" };
      } else {
        records[cccd] = readRecord(row, columns);
        count += 1;
      }
    }
  }

  if (!schemaFound) {
    throw new Error("Excel cần có cột SỐ CCCD, sáu cột THÁNG HƯỞNG LIỀN KỀ và sáu cột SỐ TIỀN TƯƠNG ỨNG, đánh số 01–06.");
  }
  return { records, count };
}
