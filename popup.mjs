import { handleBhtnPage, handlePortalWorkflow } from "./page.mjs";
import { buildRecords } from "./records.mjs";
import { readWorkbook } from "./xlsx.mjs";

const controls = document.querySelector("#controls");
const caseQuery = document.querySelector("#case-query");
const startWorkflowButton = document.querySelector("#start-workflow");
const workflowStatus = document.querySelector("#workflow-status");
const caseReport = document.querySelector("#case-report");
const caseIssues = document.querySelector("#case-issues");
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
const versionLabel = document.querySelector("#extension-version");
versionLabel.textContent = `Phiên bản ${chrome.runtime.getManifest().version}`;

const defaultFilename = "file.xlsx";
const demoFilename = "demo/sample.xlsx";
const storageKey = "bhtnWorkbookOverride";
const portalOrigin = "https://bhtn.vieclam.gov.vn";
const profileMessages = {
  unavailable: "Mở tab Thông tin đóng BHTN của hồ sơ rồi bấm Quét và điền lại.",
  "page-access-denied": "Mở tab Xử lý hồ sơ trên bhtn.vieclam.gov.vn. Trong phần Chi tiết của tiện ích, cho phép truy cập trang này rồi chạy lại.",
  "missing-cccd": "Chưa tìm thấy Số CCCD trên trang.",
  "ambiguous-cccd": "Trang đang hiển thị nhiều Số CCCD. Hãy mở đúng một hồ sơ.",
  "missing-fields": "Chưa nhận diện được đủ sáu cặp ô tháng và mức lương đóng BHTN."
};

let dataset;
let profile;
let workflowTabId;

function showStatus(message = "", kind = "info") {
  status.hidden = !message;
  status.dataset.kind = kind;
  status.textContent = message;
}

function showWorkflow(message = "") {
  workflowStatus.textContent = message;
}

function logCaseIssue(query, message) {
  const item = document.createElement("li");
  const identifier = document.createElement("strong");
  identifier.textContent = query;
  item.append(identifier, " — ", message);
  caseIssues.append(item);
  caseReport.hidden = false;
}

function workflowError(error) {
  return isPageAccessError(error) ? profileMessages["page-access-denied"] : error?.message || String(error);
}

function isPageAccessError(error) {
  return /cannot access (?:contents|(?:a |the )?(?:chrome|edge):\/\/)|must request permission to access|missing host permission/i.test(error?.message ?? "");
}

async function portalTab() {
  if (workflowTabId !== undefined) return chrome.tabs.get(workflowTabId);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error("Không tìm thấy tab đang mở.");
  return tab;
}

async function portal(action, request) {
  const tab = await portalTab();
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    func: handlePortalWorkflow,
    args: request === undefined ? [action] : [action, request]
  });
  return { tab, ...injection?.result };
}

async function domClickAtPoint(tabId, x, y) {
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: (pointX, pointY) => {
      const hit = document.elementFromPoint(pointX, pointY);
      const target = hit?.closest("button, a, [role='button'], [role='tab'], [role='menuitem'], [onclick], .ant-tabs-tab-btn, .ant-menu-item") || hit;
      if (!(target instanceof HTMLElement)) return { clicked: false };
      target.click();
      return { clicked: true, tag: target.tagName.toLowerCase() };
    },
    args: [x, y]
  });
  if (!injection?.result?.clicked) throw new Error("Không tìm thấy phần tử có thể nhấp tại vị trí đã nhận diện.");
}

async function clickPointWithDebugger(target, x, y) {
  await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
    type: "mouseMoved", x, y, buttons: 0
  });
  await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
    type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1
  });
  await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
    type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1
  });
}

async function submitCaseSearch(tabId, query) {
  const target = { tabId };
  let attached = false;
  try {
    try {
      await chrome.debugger.attach(target, "1.3");
      attached = true;
    } catch (error) {
      if (!/another debugger is already attached/i.test(error.message)) throw error;
    }

    const inject = async (action, useDomInput = !attached) => {
      const [frame] = await chrome.scripting.executeScript({
        target, world: "MAIN", func: handlePortalWorkflow,
        args: [action, { query, useDomInput }]
      });
      return frame?.result ?? { status: "search-missing" };
    };
    const prepared = await inject("prepare-search");
    if (prepared.status !== "search-input-ready") return prepared.status;
    if (attached) await chrome.debugger.sendCommand(target, "Input.insertText", { text: query });
    let button = await inject("submit-search");
    if (attached && button.status === "search-input-changed") {
      const replacement = await inject("prepare-search", true);
      if (replacement.status !== "search-input-ready") return replacement.status;
      button = await inject("submit-search");
    }
    if (button.status !== "search-click-needed") return button.status;
    await clickPointWithDebugger(target, button.x, button.y);
    return "search-clicked";
  } finally {
    if (attached) await chrome.debugger.detach(target).catch(() => {});
  }
}

async function debuggerClick(tabId, x, y) {
  const target = { tabId };
  let attached = false;
  try {
    await chrome.debugger.attach(target, "1.3");
    attached = true;
    await clickPointWithDebugger(target, x, y);
    return "debugger";
  } catch (error) {
    const detail = String(error?.message ?? "");
    if (/another debugger is already attached/i.test(detail)) {
      try {
        await domClickAtPoint(tabId, x, y);
        return "dom-fallback";
      } catch (fallbackError) {
        throw new Error(`DevTools đang giữ kết nối debugger; cú nhấp dự phòng cũng thất bại. ${fallbackError.message}`);
      }
    }
    const devtoolsHint = /debugger|attach|another/i.test(detail)
      ? " Đóng DevTools đang mở trên tab hồ sơ rồi thử lại."
      : "";
    const cause = detail ? ` Chi tiết: ${detail.slice(0, 160)}` : "";
    throw new Error(`Chrome không gửi được thao tác nhấp vào trang.${devtoolsHint}${cause}`);
  } finally {
    if (attached) await chrome.debugger.detach(target).catch(() => {});
  }
}

async function waitForResult(query) {
  const deadline = Date.now() + 10_000;
  let result;
  do {
    result = await portal("find-result", { query });
    if (!["missing-result", "loading"].includes(result.status)) return result;
    await new Promise((resolve) => setTimeout(resolve, 250));
  } while (Date.now() < deadline);
  return result;
}

async function clickSearchForCase(query, progress) {
  const { id } = await portalTab();
  const deadline = Date.now() + 12_000;
  let status;
  do {
    status = await submitCaseSearch(id, query);
    if (status === "search-clicked") {
      progress("Đã nhấn Tìm kiếm. Đang chờ dòng hồ sơ khớp…");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (Date.now() < deadline);
  if (status === "search-input-changed") throw new Error("Ô tìm kiếm chưa giữ đúng mã đã nhập.");
  throw new Error("Chưa nhấn được nút Tìm kiếm. Hãy kiểm tra ô nhập và nút trên trang Xử lý hồ sơ.");
}

async function waitForBhtn(timeout = 12_000) {
  const deadline = Date.now() + timeout;
  do {
    try {
      await refreshProfile();
      if (profile?.status === "ready") return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (Date.now() < deadline);
  return false;
}

async function waitForIdentity(timeout = 8_000) {
  const deadline = Date.now() + timeout;
  do {
    await refreshProfile();
    if (profile?.cccd) return true;
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (Date.now() < deadline);
  return false;
}

async function openBhtnTab() {
  const deadline = Date.now() + 12_000;
  let lastError = "";
  do {
    let result;
    try {
      result = await portal("bhtn-tab-target");
      if (result.status === "tab-open") return true;
    } catch (error) {
      lastError = String(error?.message ?? error);
      await new Promise((resolve) => setTimeout(resolve, 300));
      continue;
    }
    if (result?.status === "tab-click-needed") {
      await debuggerClick(result.tab.id, result.x, result.y);
      const confirmationDeadline = Date.now() + 3_000;
      do {
        const confirmed = await portal("bhtn-tab-target").catch(() => null);
        if (confirmed?.status === "tab-open") return true;
        await new Promise((resolve) => setTimeout(resolve, 200));
      } while (Date.now() < confirmationDeadline);
      throw new Error(`Đã gửi click tại (${Math.round(result.x)}, ${Math.round(result.y)}), nhưng tab vẫn chưa được chọn. Điểm click trúng ${result.hitTag}.${result.hitClass ? `.${result.hitClass.replace(/\s+/gu, ".")}` : ""}.`);
    }
    if (result?.status === "tab-offscreen") throw new Error("Tab Thông tin đóng BHTN đang ngoài vùng nhìn thấy.");
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (Date.now() < deadline);
  if (lastError) throw new Error(`Không đọc được tab BHTN trên trang: ${lastError}`);
  return false;
}

async function createBhtnTable() {
  const deadline = Date.now() + 12_000;
  do {
    let result;
    try {
      result = await portal("create-ticket-target");
    } catch {
      result = null;
    }
    if (result?.status === "create-click-needed") {
      await debuggerClick(result.tab.id, result.x, result.y);
      return true;
    }
    if (result?.status === "create-offscreen") throw new Error("Nút Tạo bảng tính hưởng TCTN đang ngoài vùng nhìn thấy.");
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (Date.now() < deadline);
  return false;
}

async function clickBhtnButton(action, label, { timeout = 5_000, waitUntilEnabled = false } = {}) {
  const deadline = Date.now() + timeout;
  let lastStatus = "save-missing";
  do {
    const result = await portal(action);
    lastStatus = result.status;
    if (result.status === "save-click-needed") {
      await debuggerClick(result.tab.id, result.x, result.y);
      await new Promise((resolve) => setTimeout(resolve, 700));
      return;
    }
    if (["save-tab-inactive", "save-ambiguous", "save-obscured", "save-offscreen"].includes(result.status)
      || (result.status === "save-disabled" && !waitUntilEnabled)) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  } while (Date.now() < deadline);

  const messages = {
    "save-tab-inactive": "Tab Thông tin đóng BHTN không còn được mở.",
    "save-ambiguous": `Tìm thấy nhiều nút ${label}; extension không chọn nút nào.`,
    "save-disabled": `Nút ${label} đang bị khóa.`,
    "save-obscured": `Nút ${label} đang bị che trên trang.`,
    "save-offscreen": `Không đưa được nút ${label} vào vùng nhìn thấy.`,
    "save-missing": `Không tìm thấy đúng nút ${label} trên trang.`
  };
  const error = new Error(messages[lastStatus] ?? messages["save-missing"]);
  error.code = lastStatus;
  throw error;
}

async function saveInformation() {
  await clickBhtnButton("save-contribution-target", "Lưu thông tin mức đóng");
  try {
    await clickBhtnButton("save-information-target", "Lưu thông tin", {
      timeout: 10_000,
      waitUntilEnabled: true
    });
  } catch (error) {
    if (error.code === "save-missing") error.code = "save-information-missing-after-contribution";
    throw error;
  }
}

async function returnToCaseList() {
  const deadline = Date.now() + 15_000;
  let clickAttempts = 0;
  let lastClickAt = 0;
  let lastStatus = "case-list-nav-missing";
  do {
    const result = await portal("case-list-target");
    lastStatus = result.status;
    if (result.status === "case-list-ready") return;
    if (result.status === "case-list-nav-click-needed"
      && clickAttempts < 2
      && Date.now() - lastClickAt >= 1_500) {
      await debuggerClick(result.tab.id, result.x, result.y);
      clickAttempts += 1;
      lastClickAt = Date.now();
    } else if (result.status === "case-list-nav-offscreen") {
      throw new Error("Mục Xử lý hồ sơ đang ngoài vùng nhìn thấy.");
    } else if (result.status === "case-list-nav-obscured") {
      throw new Error("Mục Xử lý hồ sơ đang bị phần tử khác che trên trang.");
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  } while (Date.now() < deadline);

  if (lastStatus === "case-list-nav-missing") {
    throw new Error("Không tìm thấy mục Xử lý hồ sơ ở thanh bên để quay lại danh sách.");
  }
  throw new Error(`Đã thử ${clickAttempts} lần nhưng chưa quay lại được danh sách Xử lý hồ sơ.`);
}

async function processCase(query, index, total) {
  const progress = (message) => showWorkflow(`[${index}/${total}] ${message}`);
  progress(`Đang tra cứu ${query}…`);
  await clickSearchForCase(query, progress);
  let found = await waitForResult(query);
  if (["missing-result", "search-input-changed"].includes(found.status)) {
    progress("Chưa thấy dòng khớp. Đang tra cứu lại…");
    await clickSearchForCase(query, progress);
    found = await waitForResult(query);
  }
  if (found.status === "ambiguous") throw new Error("Có nhiều dòng hồ sơ khớp với mã đã nhập.");
  if (found.status === "link-missing") throw new Error("Đã tìm thấy dòng hồ sơ nhưng chưa nhận diện được liên kết Mã hồ sơ.");
  if (found.status === "loading") throw new Error("Cổng vẫn đang tải kết quả tra cứu.");
  if (found.status === "search-input-changed") throw new Error("Nội dung ô tìm kiếm đã đổi trong lúc chờ kết quả.");
  if (found.status !== "found") {
    const count = found.count == null ? "" : ` Trang đang hiển thị ${found.count} kết quả.`;
    throw new Error(`Chưa thấy dòng khớp với ${query}.${count}`);
  }

  progress("Đang mở hồ sơ…");
  const opened = await portal("open-result", { query });
  if (opened.status !== "opening") throw new Error(opened.message ?? "Không thể mở hồ sơ đã tìm thấy.");
  return continueCurrentProfile(progress);
}

async function startWorkflow() {
  const entries = caseQuery.value.split(/[\n,;]+/u).map((value) => value.trim()).filter(Boolean);
  if (!entries.length) throw new Error("Nhập một hoặc nhiều mã hồ sơ/CCCD, mỗi mã một dòng.");
  if (!dataset?.count) throw new Error("Hãy nạp tệp Excel có dữ liệu trước khi tạo phiếu.");

  const unique = new Map();
  for (const query of entries) {
    const key = query.toLocaleLowerCase("vi-VN");
    if (!unique.has(key)) unique.set(key, query);
  }
  const queries = Array.from(unique.values());
  const granted = await chrome.permissions.request({ origins: [portalOrigin + "/*"] });
  if (!granted) throw new Error(profileMessages["page-access-denied"]);
  const tab = await portalTab();
  if (!tab.url || new URL(tab.url).origin !== portalOrigin) {
    throw new Error("Hãy mở tab Xử lý hồ sơ trên bhtn.vieclam.gov.vn rồi bấm Tra cứu và tạo phiếu.");
  }
  workflowTabId = tab.id;
  caseIssues.replaceChildren();
  caseReport.hidden = true;
  showWorkflow(`Chuẩn bị xử lý ${queries.length} hồ sơ…`);

  let saved = 0;
  let skipped = 0;
  let contributionOnly = 0;
  let failed = 0;
  let listError = "";
  try {
    await returnToCaseList();
    for (const [index, query] of queries.entries()) {
      showStatus();
      let outcome;
      try {
        outcome = await processCase(query, index + 1, queries.length);
      } catch (error) {
        outcome = { status: "error", message: workflowError(error) };
      }

      if (outcome?.status === "saved") {
        saved += 1;
      } else {
        if (outcome?.status === "missing-data") skipped += 1;
        else if (outcome?.status === "contribution-saved") contributionOnly += 1;
        else failed += 1;
        logCaseIssue(query, outcome?.message || "Chưa hoàn tất các bước điền và lưu.");
      }

      showWorkflow(`[${index + 1}/${queries.length}] Đang quay lại Xử lý hồ sơ…`);
      await returnToCaseList();
    }
  } catch (error) {
    listError = `Chưa về được danh sách Xử lý hồ sơ. ${workflowError(error)}`;
  }
  const processed = saved + skipped + contributionOnly + failed;
  const counts = [`Đã nhấn đủ hai nút lưu cho ${saved} hồ sơ.`];
  if (failed) counts.push(`${failed} hồ sơ lỗi.`);
  if (skipped) counts.push(`Bỏ qua ${skipped} hồ sơ thiếu dữ liệu Excel.`);
  if (contributionOnly) counts.push(`${contributionOnly} hồ sơ chỉ lưu mức đóng.`);
  if (processed < queries.length) counts.push(`Còn ${queries.length - processed} hồ sơ chưa chạy.`);
  const summary = `Đã xử lý ${processed}/${queries.length} hồ sơ. ${counts.join(" ")}`;
  showWorkflow(summary);
  showStatus(listError, "error");
  if (!listError && saved === queries.length) {
    await portal("show-success").catch((error) => {
      showWorkflow(`${summary} Không hiện được thông báo nổi trên trang: ${error.message}`);
    });
  }
}

async function continueCurrentProfile(progress = showWorkflow) {
  progress("Đang chờ hồ sơ tải trong 2 giây…");
  await new Promise((resolve) => setTimeout(resolve, 2000));

  progress("Đang mở tab Thông tin đóng BHTN…");
  if (!await openBhtnTab()) throw new Error("Hết thời gian chờ mà không tìm thấy tab Thông tin đóng BHTN trong trang.");

  progress("Đang đọc CCCD và đối chiếu Excel…");
  if (!await waitForIdentity()) throw new Error("Không đọc được CCCD trên hồ sơ sau khi mở tab BHTN.");
  const match = currentMatch();
  if (!match) {
    const masked = `CCCD ••••${profile.cccd.slice(-4)}`;
    return {
      status: "missing-data",
      message: `Không có dữ liệu Excel cho ${masked}; đã bỏ qua hồ sơ.`
    };
  }
  if (match.status === "duplicate") {
    throw new Error(`CCCD ••••${profile.cccd.slice(-4)} xuất hiện nhiều dòng trong Excel; cần xử lý dòng trùng trước.`);
  }
  if (match.status === "invalid") {
    throw new Error(`Dữ liệu Excel của CCCD ••••${profile.cccd.slice(-4)} sai ở cột ${match.column}.`);
  }

  progress("Đang kiểm tra bảng tính hưởng…");
  if (!await waitForBhtn(500)) {
    progress("Đang chờ nút Tạo bảng tính hưởng TCTN…");
    if (!await createBhtnTable()) throw new Error("Chưa tìm thấy nút Tạo bảng tính hưởng TCTN trong tab BHTN.");
  }

  progress("Đang chờ bảng tính hưởng…");
  if (!await waitForBhtn()) throw new Error("Đã bấm Tạo bảng tính hưởng TCTN nhưng chưa thấy các ô cần điền.");
  const outcome = await fillPage();
  if (outcome?.status === "saved") {
    progress("Đã điền dữ liệu, nhấn Lưu thông tin mức đóng rồi Lưu thông tin.");
  } else if (outcome?.status === "contribution-saved") {
    progress(outcome.message);
  } else if (outcome?.status === "filled-unsaved") {
    progress("Đã điền dữ liệu nhưng chưa hoàn thành đủ hai bước lưu. Xem thông báo chi tiết bên dưới.");
  } else if (outcome?.status === "partial") {
    progress("Dữ liệu mới được điền một phần; extension chưa thực hiện các bước lưu.");
  }
  return outcome;
}

async function run(operation) {
  controls.disabled = true;
  showStatus();
  try {
    await operation();
  } catch (error) {
    showStatus(isPageAccessError(error) ? profileMessages["page-access-denied"] : error.message, "error");
  } finally {
    workflowTabId = undefined;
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
    const kcnKcxCount = match.values.kcnKcx && profile.hasKcnKcx ? 1 : 0;
    const fieldCount = 12 + periodCount + provinceCount + kcnKcxCount;
    const periodNote = match.periodWarning ? " Kiểm tra cặp TỪ THÁNG và ĐẾN THÁNG trong Excel." : "";
    const provinceNote = profile.hasProvinceScope && !profile.provinceScope ? " Chưa có giá trị Tỉnh/thành phố trên trang." : "";
    const kcnKcxNote = !match.values.kcnKcx
      ? " Chưa có giá trị TRONG KCN/KCX trong Excel."
      : !profile.hasKcnKcx ? " Chưa tìm thấy ô NLĐ làm việc trong KCN/KCX trên trang." : "";
    profileStatus.textContent = `Đã khớp ${masked}. Sẵn sàng điền ${fieldCount} ô.${periodNote}${provinceNote}${kcnKcxNote}`;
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
    const tab = await portalTab();
    const [scanned] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: handleBhtnPage,
      args: ["scan"]
    });
    if (!scanned?.result?.status) throw new Error();
    profile = { tabId: tab.id, documentId: scanned.documentId, ...scanned.result };
  } catch (error) {
    profile = { status: isPageAccessError(error) ? "page-access-denied" : "unavailable" };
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
  return {
    fromMonth: "Từ tháng",
    toMonth: "Đến tháng",
    provinceScope: "Nơi làm việc (Trong tỉnh/ngoài tỉnh)",
    kcnKcx: "NLĐ làm việc trong KCN/KCX"
  }[field];
}

async function selectBhtnDropdown(field, value) {
  const label = fieldLabel(field);
  const deadline = Date.now() + 6_000;
  let clicks = 0;
  let optionClicked = false;
  let lastStatus = "waiting-option";
  do {
    const request = { cccd: profile.cccd, field, ...(value === undefined ? {} : { value }) };
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: profile.tabId, documentIds: [profile.documentId] },
      func: handleBhtnPage,
      args: ["dropdown-target", request]
    });
    const target = injection?.result;
    if (!target?.status) throw new Error(`Không đọc được ô ${label} trên trang.`);
    lastStatus = target.status;
    if (target.status === "selected") return target.value;
    if (target.status === "click-needed") {
      if (optionClicked && target.stage === "trigger") {
        await new Promise((resolve) => setTimeout(resolve, 120));
        continue;
      }
      if (clicks >= 2) break;
      await debuggerClick(profile.tabId, target.x, target.y);
      clicks += 1;
      optionClicked ||= target.stage === "option";
      await new Promise((resolve) => setTimeout(resolve, 180));
      continue;
    }
    if (target.status === "waiting-option") {
      await new Promise((resolve) => setTimeout(resolve, 120));
      continue;
    }
    break;
  } while (Date.now() < deadline);

  const reasons = {
    "source-missing": field === "provinceScope"
      ? "Không đọc được Tỉnh/thành phố để xác định giá trị."
      : "Excel chưa có giá trị Có hoặc Không.",
    "invalid-value": "Giá trị Excel phải là Có hoặc Không.",
    missing: `Không tìm thấy ô ${label} trong phần chi tiết mức hưởng.`,
    unavailable: `Ô ${label} đang bị khóa hoặc chưa thể thao tác.`,
    "ambiguous-options": `Không xác định được duy nhất danh sách lựa chọn cho ô ${label}.`,
    offscreen: `Không đưa được ô ${label} vào vùng nhìn thấy.`,
    obscured: `Vị trí click ô ${label} đang bị che.`,
    "cccd-changed": "Số CCCD trên trang đã thay đổi.",
    "missing-fields": "Không còn nhận diện được bảng BHTN trên trang.",
    "waiting-option": `Đã thao tác ô ${label} nhưng chưa xác nhận được lựa chọn hiển thị.`
  };
  throw new Error(reasons[lastStatus] ?? `Không chọn được giá trị cho ô ${label}.`);
}

function fillFailure(status, message) {
  showStatus(message, "error");
  return { status, message };
}

async function fillPage() {
  const match = currentMatch();
  if (profile?.status !== "ready" || match?.status !== "match") {
    return { status: "skipped", message: "Chưa có biểu mẫu và dòng Excel khớp CCCD để điền." };
  }

  let result;
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: profile.tabId, documentIds: [profile.documentId] },
      func: handleBhtnPage,
      args: ["fill", { cccd: profile.cccd, ...match.values }]
    });
    result = injection?.result;
    if (!result?.status) throw new Error();
  } catch (error) {
    const accessDenied = isPageAccessError(error);
    profile = { status: accessDenied ? "page-access-denied" : "unavailable" };
    renderProfile();
    if (accessDenied) throw error;
    throw new Error("Trang hồ sơ đã thay đổi. Hãy bấm Quét và điền lại.");
  }

  const field = fieldLabel(result.field);
  if (result.status !== "filled") {
    if (result.status === "partial") {
      const note = field ? ` Hãy kiểm tra ô ${field}.` : " Hãy kiểm tra các giá trị trên trang.";
      showScanDiagnostics(profile.diagnostics);
      return fillFailure("partial", `Trang giữ được ${result.filled} ô sau khi điền.${note}`);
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
    return fillFailure("error", messages[result.status] ?? profileMessages[result.status] ?? "Chưa thể điền dữ liệu.");
  }

  let filled = result.filled;
  let provinceScope;
  let kcnKcx;
  try {
    provinceScope = await selectBhtnDropdown("provinceScope");
    filled += 1;
    kcnKcx = await selectBhtnDropdown("kcnKcx", match.values.kcnKcx);
    filled += 1;
  } catch (error) {
    const message = `Đã điền/xác nhận ${filled} ô nhưng chưa lưu. ${error.message}`;
    showScanDiagnostics(profile.diagnostics);
    return fillFailure("partial", message);
  }

  const provinceNote = ` Đã xác nhận ${provinceScope} đang hiển thị trong ô Nơi làm việc.`;
  const kcnKcxNote = ` Đã xác nhận ${kcnKcx} đang hiển thị trong ô NLĐ làm việc trong KCN/KCX.`;
  const periodNote = result.periodSkipped ? " Cần nhập thời gian tham gia trên trang." : "";
  if (result.periodSkipped) {
    showScanDiagnostics(profile.diagnostics);
    return fillFailure("partial", `Đã điền ${filled} ô nhưng chưa lưu vì chưa nhận diện được Thời gian tham gia BHTN.${provinceNote}${kcnKcxNote}`);
  }
  try {
    await saveInformation();
  } catch (error) {
    if (error.code === "save-information-missing-after-contribution") {
      const message = `Đã điền ${filled} ô và nhấn Lưu thông tin mức đóng nhưng không tìm thấy nút Lưu thông tin.`;
      showStatus(message, "warning");
      return { status: "contribution-saved", message };
    }
    return fillFailure("filled-unsaved", `Đã điền ${filled} ô nhưng chưa hoàn thành bước lưu. ${error.message}${periodNote}${provinceNote}${kcnKcxNote}`);
  }
  showStatus(`Đã điền ${filled} ô, nhấn Lưu thông tin mức đóng rồi Lưu thông tin.${periodNote}${provinceNote}${kcnKcxNote} Hãy kiểm tra thông báo trên trang.`);
  return { status: "saved" };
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
startWorkflowButton.addEventListener("click", () => void run(startWorkflow));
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
  if (profile?.status === "missing-fields" && currentMatch()?.status === "match") {
    await continueCurrentProfile();
  } else {
    await fillPage();
  }
});
