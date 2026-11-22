import { handleBhtnPage } from "./page.mjs";
import { buildRecords } from "./records.mjs";
import { readWorkbook } from "./xlsx.mjs";

const controls = document.querySelector("#controls");
const fileInput = document.querySelector("#xlsx-file");
const fileSummary = document.querySelector("#file-summary");
const defaultButton = document.querySelector("#use-default");
const demoButton = document.querySelector("#use-demo");
const scanButton = document.querySelector("#scan");
const profileStatus = document.querySelector("#profile-status");
const scanDiagnostics = document.querySelector("#scan-diagnostics");
const scanDiagnosticText = document.querySelector("#scan-diagnostic-text");
const fillButton = document.querySelector("#fill");
const status = document.querySelector("#status");

const defaultFilename = "file.xlsx";
const demoFilename = "demo/sample.xlsx";
const storageKey = "bhtnWorkbookOverride";
const profileMessages = {
  unavailable: "Mở tab Thông tin đóng BHTN của hồ sơ rồi bấm Quét và điền lại.",
  "missing-cccd": "Chưa tìm thấy Số CCCD trên trang.",
  "ambiguous-cccd": "Trang đang hiển thị nhiều Số CCCD. Hãy mở đúng một hồ sơ.",
  "missing-fields": "Chưa nhận diện được đủ sáu cặp ô tháng và mức lương đóng BHTN."
};

let dataset;
let profile;

function showStatus(message = "", kind = "info") {
  status.hidden = !message;
  status.dataset.kind = kind;
  status.textContent = message;
}

async function run(operation) {
  controls.disabled = true;
  showStatus();
  try {
    await operation();
  } catch (error) {
    showStatus(error.message, "error");
  } finally {
    controls.disabled = false;
  }
}

function currentMatch() {
  return profile?.cccd ? dataset?.records[profile.cccd] : undefined;
}

function showScanDiagnostics(detected) {
  if (!detected) return;
  scanDiagnosticText.textContent = JSON.stringify(detected, null, 2);
  scanDiagnostics.hidden = false;
}

function renderProfile() {
  fillButton.disabled = true;
  scanDiagnostics.hidden = true;
  if (!profile?.cccd) {
    profileStatus.textContent = profileMessages[profile?.status] ?? profileMessages.unavailable;
    return;
  }

  const masked = `CCCD ••••${profile.cccd.slice(-4)}`;
  const match = currentMatch();
  if (!dataset) {
    profileStatus.textContent = `Đã đọc ${masked}. Hãy chọn tệp Excel.`;
  } else if (!dataset.count) {
    profileStatus.textContent = `Đã đọc ${masked}. Tệp Excel đang nạp chưa có dòng dữ liệu. Bấm Thử dữ liệu mẫu hoặc chọn tệp khác.`;
  } else if (!match) {
    profileStatus.textContent = `Không tìm thấy ${masked} trong Excel.`;
  } else if (match.status === "duplicate") {
    profileStatus.textContent = `${masked} xuất hiện ở nhiều dòng trong Excel.`;
  } else if (match.status === "invalid") {
    profileStatus.textContent = `Đã khớp ${masked}. Kiểm tra ô ${match.column} trong Excel.`;
  } else if (profile.status !== "ready") {
    const detected = profile.diagnostics;
    let note = profileMessages[profile.status] ?? profileMessages.unavailable;
    if (detected) {
      const { layout, monthCount, salaryCount, visibleMonthCount, visibleSalaryCount } = detected;
      if (layout === "ambiguous") {
        note = "Tìm thấy nhiều nhóm ô BHTN trên trang. Hãy chỉ mở một bảng mức đóng.";
      } else if (visibleMonthCount > monthCount || visibleSalaryCount > salaryCount) {
        note += ` Có thể nhập ${monthCount}/${visibleMonthCount} ô tháng và ${salaryCount}/${visibleSalaryCount} ô lương đã dò được.`;
      } else {
        note += ` Tìm thấy ${monthCount}/6 ô tháng và ${salaryCount}/6 ô lương.`;
      }
      showScanDiagnostics(detected);
    }
    profileStatus.textContent = `Đã khớp ${masked}. ${note}`;
  } else {
    const periodCount = match.values.fromMonth && profile.hasParticipationPeriod ? 2 : 0;
    const provinceCount = profile.provinceScope && profile.hasProvinceScope ? 1 : 0;
    const fieldCount = 12 + periodCount + provinceCount;
    const periodNote = match.periodWarning ? " Kiểm tra cặp TỪ THÁNG và ĐẾN THÁNG trong Excel." : "";
    const provinceNote = profile.hasProvinceScope && !profile.provinceScope ? " Chưa có giá trị Tỉnh/thành phố trên trang." : "";
    profileStatus.textContent = `Đã khớp ${masked}. Sẵn sàng điền ${fieldCount} ô.${periodNote}${provinceNote}`;
    fillButton.disabled = false;
  }
}

function renderDataset() {
  if (!dataset) {
    fileSummary.textContent = "Chưa nạp tệp Excel";
  } else {
    const description = dataset.demo ? "dữ liệu giả lập" : dataset.count ? `${dataset.count} CCCD` : "chưa có dòng dữ liệu hợp lệ";
    fileSummary.textContent = `${dataset.filename} · ${description}`;
  }
  defaultButton.hidden = !dataset?.alternate;
  renderProfile();
}

async function loadDataset(buffer, filename, alternate = false) {
  const sheets = await readWorkbook(buffer);
  return { ...buildRecords(sheets), filename, alternate };
}

async function readBundledFile(filename) {
  const response = await fetch(chrome.runtime.getURL(filename), { cache: "no-store" });
  if (!response.ok) throw new Error(`Không đọc được ${filename}. Hãy chọn tệp Excel.`);
  return loadDataset(await response.arrayBuffer(), filename);
}

async function refreshProfile() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) throw new Error();
    const [scanned] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: handleBhtnPage,
      args: ["scan"]
    });
    if (!scanned?.result?.status) throw new Error();
    profile = { tabId: tab.id, documentId: scanned.documentId, ...scanned.result };
  } catch {
    profile = { status: "unavailable" };
  }
  renderProfile();
}

async function importFile(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Hãy chọn tệp Excel có đuôi .xlsx.");
  dataset = await loadDataset(await file.arrayBuffer(), file.name, true);
  renderDataset();
  try {
    await chrome.storage.session.set({ [storageKey]: dataset });
  } catch {
    await chrome.storage.session.remove(storageKey).catch(() => {});
    fileSummary.textContent += " · dùng trong lần mở này";
  }
  await refreshAndFill();
}

function fieldLabel(field) {
  const indexed = /^(months|salaries)\[(\d+)\]$/.exec(field ?? "");
  if (indexed) {
    const label = indexed[1] === "months" ? "Tháng" : "Mức lương đóng BHTN";
    return `${label} ${Number(indexed[2]) + 1}`;
  }
  return { fromMonth: "Từ tháng", toMonth: "Đến tháng", provinceScope: "Nơi làm việc (Trong tỉnh/ngoài tỉnh)" }[field];
}

async function fillPage() {
  const match = currentMatch();
  if (profile?.status !== "ready" || match?.status !== "match") return;

  let result;
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: profile.tabId, documentIds: [profile.documentId] },
      func: handleBhtnPage,
      args: ["fill", { cccd: profile.cccd, ...match.values }]
    });
    result = injection?.result;
    if (!result?.status) throw new Error();
  } catch {
    profile = { status: "unavailable" };
    renderProfile();
    throw new Error("Trang hồ sơ đã thay đổi. Hãy bấm Quét và điền lại.");
  }

  const provinceNote = {
    selected: ` Đã chọn ${result.provinceScope}.`,
    "source-missing": " Chưa đọc được Tỉnh/thành phố trong phần chi tiết.",
    missing: " Chưa tìm thấy ô Nơi làm việc (Trong tỉnh/ngoài tỉnh).",
    unavailable: " Ô Nơi làm việc chưa nhận lựa chọn Trong tỉnh hoặc Ngoài tỉnh."
  }[result.provinceScopeStatus] ?? "";
  if (result.status === "filled") {
    const periodNote = result.periodSkipped ? " Cần nhập thời gian tham gia trên trang." : "";
    showStatus(`Đã điền ${result.filled} ô.${periodNote}${provinceNote} Kiểm tra dữ liệu trên trang trước khi lưu.`);
    if (result.provinceScopeStatus === "missing" || result.provinceScopeStatus === "unavailable") {
      showScanDiagnostics(profile.diagnostics);
    }
    return;
  }
  const field = fieldLabel(result.field);
  if (result.status === "partial") {
    const note = field ? ` Hãy kiểm tra ô ${field}.` : " Hãy kiểm tra các giá trị trên trang.";
    showStatus(`Trang giữ được ${result.filled} ô sau khi điền.${note}${provinceNote}`, "error");
    showScanDiagnostics(profile.diagnostics);
    return;
  }

  const messages = {
    "cccd-changed": "Số CCCD trên trang đã thay đổi. Hãy kiểm tra lại hồ sơ trước khi điền.",
    "invalid-data": field
      ? `Ô ${field} từ chối giá trị Excel. Hãy kiểm tra định dạng trên trang.`
      : "Biểu mẫu từ chối một giá trị Excel. Hãy kiểm tra định dạng trên trang.",
    "missing-fields": "Chưa nhận diện được đủ ô cần điền. Hãy mở tab Thông tin đóng BHTN rồi thử lại."
  };
  await refreshProfile();
  if (result.status === "invalid-data") showScanDiagnostics(profile.diagnostics);
  showStatus(messages[result.status] ?? profileMessages[result.status] ?? "Chưa thể điền dữ liệu.", "error");
}

async function refreshAndFill() {
  await refreshProfile();
  await fillPage();
}

fileInput.addEventListener("change", () => {
  const [file] = fileInput.files;
  fileInput.value = "";
  if (file) void run(() => importFile(file));
});
scanButton.addEventListener("click", () => void run(refreshAndFill));
fillButton.addEventListener("click", () => void run(fillPage));
demoButton.addEventListener("click", () => void run(async () => {
  dataset = { ...await readBundledFile(demoFilename), demo: true };
  renderDataset();
  await refreshAndFill();
}));
defaultButton.addEventListener("click", () => void run(async () => {
  const next = await readBundledFile(defaultFilename);
  await chrome.storage.session.remove(storageKey);
  dataset = next;
  renderDataset();
  await refreshAndFill();
}));

void run(async () => {
  const loadDefaultOrOverride = async () => {
    const saved = await chrome.storage.session.get(storageKey).catch(() => ({}));
    return saved[storageKey] ?? readBundledFile(defaultFilename);
  };
  const [loaded] = await Promise.allSettled([loadDefaultOrOverride(), refreshProfile()]);
  if (loaded.status === "fulfilled") dataset = loaded.value;
  renderDataset();
  if (loaded.status === "rejected") throw loaded.reason;
  await fillPage();
});
