export function handleForm(action, assignments = []) {
  // Chrome serializes this function when injecting it into the page.
  const stateKey = Symbol.for("csv-auto-fill.fields");
  const state = globalThis[stateKey] ??= {
    previouslyScanned: new WeakMap(),
    currentFields: new Map(),
    documentToken: Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
    nextId: 0,
  };
  const inputTypes = new Set([
    "text", "search", "email", "tel", "url", "number",
    "date", "datetime-local", "month", "time", "week",
  ]);
  const lengthLimitedTypes = new Set(["text", "search", "email", "tel", "url", "textarea"]);

  function isFillable(element) {
    const supported = inputTypes.has(element.type)
      || element.type === "textarea"
      || element.type === "select-one";
    if (!supported || element.readOnly || element.matches(":disabled") || element.closest("[inert]")) {
      return false;
    }
    const { width, height } = element.getBoundingClientRect();
    if (!width || !height || getComputedStyle(element).visibility !== "visible") {
      return false;
    }
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor);
      if (style.opacity === "0" || style.contentVisibility === "hidden") {
        return false;
      }
    }
    return true;
  }

  function describe(element) {
    const normalize = (value) => value?.replace(/\s+/g, " ").trim() || "";
    const referencedIds = normalize(element.getAttribute("aria-labelledby")).split(" ").filter(Boolean);
    const referencedLabel = normalize(referencedIds
      .map((id) => document.getElementById(id)?.textContent)
      .join(" "));
    const linkedLabel = normalize(Array.from(element.labels, (label) => {
      const copy = label.cloneNode(true);
      copy.querySelectorAll("input, textarea, select").forEach((control) => control.remove());
      return copy.textContent;
    }).join(" "));
    return {
      id: element.id,
      name: element.name,
      label: referencedLabel || normalize(element.getAttribute("aria-label")) || linkedLabel,
      placeholder: element.getAttribute("placeholder") || "",
      type: element.type,
    };
  }

  function matches(previous, description, form) {
    return previous?.form === form
      && Object.entries(description).every(([key, value]) => previous.description[key] === value);
  }

  function writeValue(element, value) {
    const probe = element.cloneNode(true);
    if (element instanceof HTMLSelectElement) {
      const availableOptions = Array.from(probe.options)
        .filter((option) => !option.disabled && !option.closest("optgroup[disabled]"));
      const valueMatches = availableOptions.filter((option) => option.value === value);
      const candidates = valueMatches.length
        ? valueMatches
        : availableOptions.filter((option) => option.label.trim() === value.trim());
      if (candidates.length !== 1) {
        return false;
      }
      probe.selectedIndex = candidates[0].index;
      if (!probe.validity.valid) {
        return false;
      }
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex")
        .set.call(element, probe.selectedIndex);
      return true;
    }

    if (element instanceof HTMLInputElement && /[\r\n]/.test(value)) {
      return false;
    }
    probe.value = value;
    if (!probe.validity.valid || (value !== "" && probe.value === "")) {
      return false;
    }
    if (lengthLimitedTypes.has(element.type)) {
      const length = probe.value.length;
      if ((probe.maxLength >= 0 && length > probe.maxLength)
        || (length > 0 && probe.minLength >= 0 && length < probe.minLength)) {
        return false;
      }
    }

    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, probe.value);
    return true;
  }

  if (action === "scan") {
    const fields = [];
    state.currentFields.clear();
    for (const element of document.querySelectorAll("input, textarea, select")) {
      if (!isFillable(element)) {
        continue;
      }
      const description = describe(element);
      const previous = state.previouslyScanned.get(element);
      const token = matches(previous, description, element.form)
        ? previous.token
        : `${state.documentToken}-${state.nextId++}`;
      state.previouslyScanned.set(element, { description, form: element.form, token });
      state.currentFields.set(token, element);
      fields.push({ ...description, index: fields.length, token });
    }
    return fields;
  }

  if (action === "fill") {
    return assignments.map(({ field, value }) => {
      const element = state.currentFields.get(field.token);
      const previous = element && state.previouslyScanned.get(element);
      if (!element?.isConnected || !isFillable(element)
        || !matches(previous, describe(element), element.form)) {
        return { index: field.index, status: "missing" };
      }
      if (!writeValue(element, value)) {
        return { index: field.index, status: "invalid" };
      }

      element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
      return { index: field.index, status: "filled" };
    });
  }

  throw new Error("Thao tác không hợp lệ.");
}

export async function handleBhtnPage(action, request) {
  // Keep the injected function independent of its module scope.
  const monthTypes = new Set(["text", "tel", "search", "month"]);
  const salaryTypes = new Set(["text", "tel", "search", "number"]);
  const visibleTypes = new Set([...monthTypes, ...salaryTypes, "date", "datetime-local", "week"]);
  const monthCount = 6;
  const monthFormat = /^(0[1-9]|1[0-2])\/[0-9]{4}$/;
  const salaryFormat = /^[0-9]+(?:\.[0-9]+)?$/;
  const sectionTitle = "mức đóng 6 tháng liền cuối";
  const benefitTitle = /^chi tiết mức hưởng trợ cấp thất nghiệp$/u;
  const provinceSourceLabel = /^tỉnh\s*\/\s*thành phố$/u;
  const provinceTargetLabel = /^nơi làm việc\s*\(\s*trong tỉnh\s*\/\s*ngoài tỉnh\s*\)$/u;
  const kcnKcxTargetLabel = /^nlđ làm việc trong kcn\/kcx$/u;
  // Retain the pre-2025 province labels still shown in older portal records.
  const provinceNames = new Set([
    "an giang", "bà rịa - vũng tàu", "bạc liêu", "bắc giang", "bắc kạn", "bắc ninh",
    "bến tre", "bình định", "bình dương", "bình phước", "bình thuận", "cà mau", "cao bằng",
    "cần thơ", "đà nẵng", "đắk lắk", "đắk nông", "điện biên", "đồng nai", "đồng tháp",
    "gia lai", "hà giang", "hà nam", "hà nội", "hà tĩnh", "hải dương", "hải phòng", "hậu giang",
    "hòa bình", "hồ chí minh", "huế", "hưng yên", "khánh hòa", "kiên giang", "kon tum", "lai châu",
    "lâm đồng", "lạng sơn", "lào cai", "long an", "nam định", "nghệ an", "ninh bình", "ninh thuận",
    "phú thọ", "phú yên", "quảng bình", "quảng nam", "quảng ngãi", "quảng ninh", "quảng trị",
    "sóc trăng", "sơn la", "tây ninh", "thái bình", "thái nguyên", "thanh hóa", "thừa thiên huế",
    "tiền giang", "trà vinh", "tuyên quang", "vĩnh long", "vĩnh phúc", "yên bái",
  ]);
  const tableSelector = 'table, [role="table"], [role="grid"]';
  const headingSelector = 'h1, h2, h3, h4, h5, h6, [role="heading"], legend';
  const textSelector = `${headingSelector}, label, p, span, div, strong, b, em, font, caption, th, td`;
  const mainLabels = {
    month: /^tháng(?:\s*\/\s*năm| đóng bhtn| \(mm\s*\/\s*yyyy\))?$/u,
    salary: /^mức lương đóng bhtn(?:\s*\((?:đồng|vnđ|vnd|đ|₫)\))?$/u,
  };
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;

  function normalized(text) {
    return (text || "").normalize("NFC").replace(/\s+/gu, " ").trim().toLowerCase();
  }

  function label(text) {
    return normalized(text).replace(/(?:\s*[:*])+$/u, "").trim();
  }

  function visible(element, { width, height } = element.getBoundingClientRect()) {
    if (!width || !height || getComputedStyle(element).visibility !== "visible") {
      return false;
    }
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor);
      if (style.opacity === "0" || style.contentVisibility === "hidden") {
        return false;
      }
    }
    return true;
  }

  function readIdentity() {
    const identityPattern = /(?:^|[^\p{L}\p{N}_])số cccd\s*:?\s*([0-9]{12})(?![\p{L}\p{N}_])/gu;
    const bodyText = normalized(document.body?.innerText);
    const renderedNumbers = new Set(Array.from(bodyText.matchAll(identityPattern), (match) => match[1]));
    if (!renderedNumbers.size) {
      return { cccd: null, status: "missing-cccd" };
    }

    // Rendered text can include transparent elements. Collect only visible text nodes.
    const text = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const visibility = new WeakMap();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !node.textContent.trim()) {
        continue;
      }
      if (!visibility.has(parent)) {
        visibility.set(parent, visible(parent));
      }
      if (visibility.get(parent)) {
        text.push(node.textContent);
      }
    }
    const numbers = new Set(Array.from(normalized(text.join(" ")).matchAll(identityPattern), (match) => match[1])
      .filter((number) => renderedNumbers.has(number)));
    if (numbers.size !== 1) {
      return { cccd: null, status: numbers.size ? "ambiguous-cccd" : "missing-cccd" };
    }
    return { cccd: numbers.values().next().value, status: "ready" };
  }

  function eligible(input, types) {
    return types.has(input.type) && input.isConnected && !isReadOnly(input) && !isDisabled(input)
      && !input.closest("[inert], [aria-hidden='true']") && visible(input);
  }

  function isReadOnly(input) {
    return input.readOnly || Boolean(input.closest("[aria-readonly='true']"));
  }

  function isDisabled(input) {
    return input.matches(":disabled") || Boolean(input.closest("[aria-disabled='true']"));
  }

  function monthControl(input) {
    const widgets = [
      ["ng-zorro", "nz-date-picker, nz-month-picker, nz-range-picker"],
      ["ant-picker", ".ant-picker, .ant-calendar-picker"],
      ["angular-material", "input.mat-datepicker-input"],
      ["primeng", "p-calendar, p-datepicker, .p-datepicker-input"],
      ["mui", '[class*="MuiPickers"]'],
      ["kendo", "kendo-datepicker, kendo-dateinput, .k-datepicker, .k-dateinput"],
      ["flatpickr", ".flatpickr-input"],
      ["jquery-ui", ".hasDatepicker"],
      ["bootstrap-datepicker", '[data-provide="datepicker"]'],
      ["telerik", ".RadPicker, .RadMonthYearPicker"],
      ["native-month", 'input[type="month"]'],
    ];
    const widget = zorroPicker(input) ? "ng-zorro" : widgets.find(([, selector]) => input.closest(selector))?.[0];
    return {
      type: input.type,
      readOnly: isReadOnly(input),
      disabled: isDisabled(input),
      ...(widget ? { widget } : {}),
    };
  }

  function zorroPicker(input) {
    const wrapper = input.parentElement;
    if (input.type !== "text" || !wrapper?.matches(".ant-picker-input")
      || !/^mm\s*\/\s*yyyy$/u.test(normalized(input.placeholder))) {
      return null;
    }
    const component = input.closest("nz-date-picker, nz-month-picker, nz-range-picker");
    const angularPicker = Array.from(input.classList).some((name) => /^ng-tns-c[0-9]+-[0-9]+$/.test(name));
    return component || (angularPicker ? input.closest(".ant-picker") || wrapper : null);
  }

  function namedElements(element) {
    return (element.getAttribute("aria-labelledby") || "").split(/\s+/u).filter(Boolean)
      .map((id) => document.getElementById(id)).filter(Boolean);
  }

  function labelsFor(element) {
    const names = namedElements(element).map((reference) => reference.textContent);
    return [element.getAttribute("aria-label"), names.join(" "), element.getAttribute("title")].map(label);
  }

  function hasSectionTitle(group, firstRow = group) {
    const titleMatches = (element) => element && visible(element)
      && [label(element.innerText), ...labelsFor(element)].includes(sectionTitle);
    if (titleMatches(group.caption) || Array.from(group.rows || []).some((row) => row.cells.length === 1
      && titleMatches(row.cells[0]))) {
      return true;
    }
    for (let item = firstRow; item && item !== document.body; item = item.parentElement) {
      if (labelsFor(item).includes(sectionTitle)) {
        return true;
      }
      for (let sibling = item.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (!visible(sibling)) {
          continue;
        }
        if (titleMatches(sibling)) {
          return true;
        }
        if (sibling.matches(tableSelector) || sibling.querySelector(tableSelector) || visibleInputs(sibling).length) {
          break;
        }
        const headings = Array.from(sibling.querySelectorAll(headingSelector)).filter((heading) => visible(heading));
        if (headings.length || sibling.matches(headingSelector)) {
          if (headings.length === 1 && titleMatches(headings[0])) {
            return true;
          }
          break;
        }
      }
      if (item.parentElement?.tagName === "FIELDSET"
        && Array.from(item.parentElement.children).some((child) => child.tagName === "LEGEND" && titleMatches(child))) {
        return true;
      }
    }
    return false;
  }

  function visibleInputs(container) {
    return Array.from(container.querySelectorAll("input"))
      .filter((input) => visibleTypes.has(input.type) && !input.matches(".ant-select-selection-search-input") && visible(input));
  }

  function matchesRowLabel(element, pattern) {
    return visible(element) && [label(element.innerText), ...labelsFor(element)].some((text) => pattern.test(text));
  }

  function controlsInRow(rows, pattern) {
    const labeledRows = rows.filter(({ row, cells }) => matchesRowLabel(row, pattern)
      || cells.some((cell) => matchesRowLabel(cell, pattern)
        || Array.from(cell.querySelectorAll("label, span, strong, b"))
          .some((marker) => matchesRowLabel(marker, pattern))));
    const row = labeledRows.length === 1 ? labeledRows[0].row : null;
    return { row, inputs: row ? visibleInputs(row) : [], present: labeledRows.length > 0 };
  }

  function tableRows(table) {
    if (table instanceof HTMLTableElement) {
      return Array.from(table.rows, (row) => ({ row, cells: Array.from(row.cells) }));
    }
    return Array.from(table.querySelectorAll('[role="row"]'))
      .filter((row) => row.closest(tableSelector) === table)
      .map((row) => ({
        row,
        cells: Array.from(row.querySelectorAll('[role="rowheader"], [role="columnheader"], [role="cell"], [role="gridcell"]'))
          .filter((cell) => cell.closest('[role="row"]') === row),
      }));
  }

  function plainRows(pattern) {
    const rows = new Map();
    for (const marker of document.querySelectorAll(textSelector)) {
      if (marker.closest(tableSelector) || !matchesRowLabel(marker, pattern)) {
        continue;
      }
      for (let row = marker; row && row !== document.body; row = row.parentElement) {
        const inputs = visibleInputs(row);
        if (inputs.length >= monthCount) {
          if (inputs.length === monthCount) {
            rows.set(row, inputs);
          }
          break;
        }
      }
    }
    return rows;
  }

  function textMarkers() {
    const result = { heading: [], month: [], salary: [] };
    for (const element of document.querySelectorAll(textSelector)) {
      const text = label(element.innerText);
      const key = text === sectionTitle ? "heading" : Object.keys(mainLabels)
        .find((kind) => mainLabels[kind].test(text));
      if (!key) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      if (visible(element, rect)) {
        result[key].push({ element, rect });
      }
    }
    for (const key of Object.keys(result)) {
      const elements = new Set(result[key].map(({ element }) => element));
      const outer = new Set();
      for (const { element } of result[key]) {
        for (let ancestor = element.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
          if (elements.has(ancestor)) {
            outer.add(ancestor);
          }
        }
      }
      result[key] = result[key].filter(({ element }) => !outer.has(element));
    }
    return result;
  }

  function commonContainer(...elements) {
    for (let candidate = elements[0]; candidate && candidate !== document.body; candidate = candidate.parentElement) {
      if (elements.every((element) => candidate.contains(element))) {
        return candidate;
      }
    }
    return null;
  }

  function withinHeading(heading, row) {
    const gap = row.top - heading.bottom;
    return gap >= -8 && gap <= 160 && row.right >= heading.left - 32 && row.left <= heading.right + 240;
  }

  function hasNearbyHeading(markers, container, firstRow) {
    const row = firstRow.getBoundingClientRect();
    return markers.some(({ element, rect }) => commonContainer(element, container) && withinHeading(rect, row));
  }

  function alignedRows(markers, observe, addGroup) {
    const centerY = (rect) => (rect.top + rect.bottom) / 2;
    for (const heading of markers.heading) {
      for (const month of markers.month) {
        if (!withinHeading(heading.rect, month.rect)) {
          continue;
        }
        for (const salary of markers.salary) {
          const heightGap = centerY(salary.rect) - centerY(month.rect);
          const scope = commonContainer(heading.element, month.element, salary.element);
          if (!scope || heightGap < 15 || heightGap > 125 || Math.abs(month.rect.left - salary.rect.left) > 32) {
            continue;
          }
          const inputs = visibleInputs(scope).map((input) => ({ input, rect: input.getBoundingClientRect() }));
          const matched = (marker) => inputs.filter(({ rect }) => rect.left >= marker.rect.right - 6
            && Math.abs(centerY(rect) - centerY(marker.rect)) <= Math.min(16, heightGap / 3))
            .sort((a, b) => a.rect.left - b.rect.left);
          const months = matched(month);
          const salaries = matched(salary);
          const monthInputs = months.map(({ input }) => input);
          const salaryInputs = salaries.map(({ input }) => input);
          observe(monthInputs, salaryInputs);
          if (months.length !== monthCount || salaries.length !== monthCount
            || !months.every(({ input, rect }, index) => Math.abs(rect.left - salaries[index].rect.left) <= 12
              && (!index || rect.left - months[index - 1].rect.left >= 16)
              && (input.type === "month" || monthFormat.test(input.value)
                || /^(?:mm\s*\/\s*yyyy|tháng\s*\/\s*năm)$/u.test(normalized(input.placeholder))))) {
            continue;
          }
          addGroup(scope, "aligned-rows", monthInputs, salaryInputs);
        }
      }
    }
  }

  function inputHasLabel(input, target) {
    const matches = (element) => element && visible(element) && label(element.innerText) === target;
    const associatedLabels = Array.from(input.labels).filter((element) => visible(element));
    const [direct, referenced, title] = labelsFor(input);
    if (direct || referenced || associatedLabels.length) {
      return direct === target || referenced === target || associatedLabels.some(matches);
    }
    if (title === target) {
      return true;
    }
    // Support a nearby text label in markup without a label/for association.
    for (let wrapper = input; wrapper && wrapper !== document.body; wrapper = wrapper.parentElement) {
      if (wrapper !== input && visibleInputs(wrapper).length !== 1) {
        break;
      }
      const previous = wrapper.previousElementSibling;
      if (matches(previous) && !visibleInputs(previous).length) {
        return true;
      }
    }
    return false;
  }

  function minimalMatches(container, selector, pattern) {
    const matches = Array.from(container.querySelectorAll(selector))
      .filter((element) => pattern.test(label(element.innerText)) && visible(element));
    return matches.filter((element) => !matches.some((child) => child !== element && element.contains(child)));
  }

  function benefitSection(fields) {
    const contributions = [...fields.months, ...fields.salaries];
    const headings = minimalMatches(document, textSelector, benefitTitle).filter((heading) =>
      contributions.every((input) => heading.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_PRECEDING));
    const related = headings.map((heading) => ({ heading, scope: commonContainer(heading, ...contributions) }))
      .filter(({ scope }) => scope);
    return related.length === 1 ? related[0] : null;
  }

  function inBenefitSection(section, element) {
    return section.scope.contains(element)
      && Boolean(section.heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  function sourceControls(container, section) {
    const selector = "input, select, .ant-select-selector";
    const controls = Array.from(container.querySelectorAll(selector));
    if (container.matches(selector)) {
      controls.unshift(container);
    }
    return controls.filter((control) => inBenefitSection(section, control) && visible(control)
      && (control instanceof HTMLInputElement
        ? ["text", "search"].includes(control.type) && !control.matches(".ant-select-selection-search-input")
        : !(control instanceof HTMLSelectElement) || !control.multiple));
  }

  function findProvinceSource(section) {
    const labels = minimalMatches(section.scope, "label, .label-text, span, nz-form-label", provinceSourceLabel)
      .filter((element) => inBenefitSection(section, element));
    if (labels.length !== 1) {
      return null;
    }
    const marker = labels[0];
    const direct = marker.closest("label")?.control;
    if (direct) {
      const control = direct.closest(".ant-select-selector") || direct;
      return sourceControls(control, section).includes(control) ? control : null;
    }
    for (let wrapper = marker, depth = 0; wrapper && depth < 5; wrapper = wrapper.parentElement, depth++) {
      if (wrapper === section.scope) {
        break;
      }
      const fields = sourceControls(wrapper, section);
      if (fields.length) {
        return fields.length === 1 ? fields[0] : null;
      }
      const next = wrapper.nextElementSibling;
      if (next && inBenefitSection(section, next) && !next.matches("label, .label-text, nz-form-label")
        && !next.querySelector("label, .label-text, nz-form-label")) {
        const nearby = sourceControls(next, section);
        if (nearby.length) {
          return nearby.length === 1 ? nearby[0] : null;
        }
      }
    }
    return null;
  }

  function selectionText(control) {
    const items = Array.from(control.querySelectorAll(".ant-select-selection-item"))
      .filter((item) => visible(item));
    return items.length === 1 ? items[0].getAttribute("title") || items[0].innerText : "";
  }

  function readProvinceScope(section) {
    const control = findProvinceSource(section);
    if (!control) {
      return null;
    }
    let text;
    if (control instanceof HTMLSelectElement) {
      const selected = control.selectedOptions[0];
      text = selected?.value ? selected.label : "";
    } else if (control instanceof HTMLInputElement) {
      text = control.value;
    } else {
      text = selectionText(control);
    }
    const name = normalized(text).replace(/^(?:tỉnh\s+|thành phố\s+|tp(?:\.\s*|\s+))/u, "")
      .replace(/\s*[-–—]\s*/gu, " - ").replaceAll("hoá", "hóa").replaceAll("hoà", "hòa");
    if (!provinceNames.has(name)) {
      return null;
    }
    return name === "đà nẵng" ? "Trong tỉnh" : "Ngoài tỉnh";
  }

  function findLabeledSelect(section, targetLabel) {
    const { scope } = section;
    const searchSelector = "input.ant-select-selection-search-input";
    const hostSelector = "nz-select, .ant-select";
    const matchesLabel = (text) => targetLabel.test(label(text).replace(/^\*+\s*/u, ""));
    const candidates = [];
    for (const search of scope.querySelectorAll(searchSelector)) {
      const host = search.closest(hostSelector);
      const trigger = search.closest(".ant-select-selector");
      if (!host || !trigger || !host.contains(trigger) || !visible(trigger)
        || !inBenefitSection(section, host)
        || host.matches(".ant-select-multiple, [aria-multiselectable='true']")
        || host.querySelectorAll(searchSelector).length !== 1) {
        continue;
      }
      const associatedLabels = [...Array.from(search.labels || []), ...scope.querySelectorAll("label[for]")]
        .filter((element) => element.control === search || (host.id && element.htmlFor === host.id));
      const named = [search, trigger, host].some((element) => labelsFor(element).some(matchesLabel))
        || associatedLabels.some((element) => visible(element) && matchesLabel(element.innerText));
      const formItem = host.closest("nz-form-item, .ant-form-item, .form-group, [role='group']");
      const groupLabel = formItem && formItem.querySelectorAll(searchSelector).length === 1
        && Array.from(formItem.querySelectorAll("nz-form-label, label, .label-text"))
          .some((element) => !host.contains(element) && visible(element) && matchesLabel(element.innerText));
      let adjacentLabel = false;
      for (let wrapper = host, depth = 0; wrapper && depth < 4; wrapper = wrapper.parentElement, depth++) {
        if (wrapper === scope) {
          break;
        }
        const sibling = wrapper.previousElementSibling;
        if (sibling && inBenefitSection(section, sibling) && visible(sibling) && !sibling.matches(hostSelector)
          && !sibling.querySelector(`input, select, ${hostSelector}`) && matchesLabel(sibling.innerText)) {
          adjacentLabel = true;
          break;
        }
        if (wrapper === formItem || wrapper.parentElement?.querySelectorAll(searchSelector).length !== 1) {
          break;
        }
      }
      if (named || groupLabel || adjacentLabel) {
        candidates.push({ host, trigger, search });
      }
    }
    return candidates.length === 1 ? candidates[0] : null;
  }

  function findProvinceScope(section) {
    return findLabeledSelect(section, provinceTargetLabel);
  }

  function findKcnKcx(section) {
    return findLabeledSelect(section, kcnKcxTargetLabel);
  }

  function dropdownClickPoint(element) {
    element.scrollIntoView({ block: "center", inline: "center" });
    const bounds = element.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) {
      return { status: "offscreen" };
    }
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(element.contains(hit) || hit.contains(element))) {
      return { status: "obscured" };
    }
    return { status: "click-needed", x, y };
  }

  function emptyDiagnostics() {
    return {
      layout: "none",
      hasHeading: false,
      hasMonthLabel: false,
      hasSalaryLabel: false,
      visibleMonthCount: 0,
      visibleSalaryCount: 0,
      monthCount: 0,
      salaryCount: 0,
      periodCount: 0,
      monthControls: [],
    };
  }

  function findFields() {
    const diagnostics = emptyDiagnostics();
    const markers = textMarkers();
    diagnostics.hasHeading = markers.heading.length > 0;
    diagnostics.hasMonthLabel = markers.month.length > 0;
    diagnostics.hasSalaryLabel = markers.salary.length > 0;
    const groups = [];
    function observe(monthInputs, salaryInputs) {
      const months = monthInputs.filter((input) => eligible(input, monthTypes));
      const salaries = salaryInputs.filter((input) => eligible(input, salaryTypes));
      if (monthInputs.length > diagnostics.visibleMonthCount) {
        diagnostics.visibleMonthCount = monthInputs.length;
        diagnostics.monthControls = monthInputs.slice(0, monthCount).map(monthControl);
      }
      diagnostics.visibleSalaryCount = Math.max(diagnostics.visibleSalaryCount, salaryInputs.length);
      diagnostics.monthCount = Math.max(diagnostics.monthCount, months.length);
      diagnostics.salaryCount = Math.max(diagnostics.salaryCount, salaries.length);
      return { months, salaries };
    }
    function addGroup(container, layout, monthInputs, salaryInputs) {
      if (diagnostics.layout === "none") {
        diagnostics.layout = layout;
      }
      const { months, salaries } = observe(monthInputs, salaryInputs);
      const used = new Set([...months, ...salaries]);
      if (monthInputs.length !== monthCount || salaryInputs.length !== monthCount
        || used.size !== monthCount * 2 || [...used].some((input) => input.form !== months[0].form)) {
        return;
      }
      if (groups.some((group) => group.months.every((input) => months.includes(input))
        && group.salaries.every((input) => salaries.includes(input)))) {
        return;
      }
      groups.push({ container, layout, months, salaries, used });
    }
    for (const table of document.querySelectorAll(tableSelector)) {
      const rows = tableRows(table);
      const months = controlsInRow(rows, mainLabels.month);
      const salaries = controlsInRow(rows, mainLabels.salary);
      if (!hasSectionTitle(table)
        && !(months.row && salaries.row && hasNearbyHeading(markers.heading, table, months.row))) {
        continue;
      }
      diagnostics.hasHeading = true;
      diagnostics.hasMonthLabel ||= months.present;
      diagnostics.hasSalaryLabel ||= salaries.present;
      const layout = table instanceof HTMLTableElement ? "native-table" : "aria-table";
      addGroup(table, layout, months.inputs, salaries.inputs);
    }
    const plainMonths = plainRows(mainLabels.month);
    const plainSalaries = plainRows(mainLabels.salary);
    for (const [monthRow, months] of plainMonths) {
      for (const [salaryRow, salaries] of plainSalaries) {
        const container = commonContainer(monthRow, salaryRow);
        if (!container || container === monthRow || container === salaryRow) {
          continue;
        }
        const firstRow = monthRow.compareDocumentPosition(salaryRow) & Node.DOCUMENT_POSITION_FOLLOWING
          ? monthRow
          : salaryRow;
        if (hasSectionTitle(container, firstRow) || hasNearbyHeading(markers.heading, container, firstRow)) {
          diagnostics.hasHeading = true;
          diagnostics.hasMonthLabel = true;
          diagnostics.hasSalaryLabel = true;
          addGroup(container, "plain-rows", months, salaries);
        }
      }
    }
    alignedRows(markers, observe, addGroup);
    if (groups.length !== 1) {
      if (groups.length > 1) {
        diagnostics.layout = "ambiguous";
      }
      return { fields: null, diagnostics };
    }
    const { container, layout, months, salaries, used } = groups[0];
    const scope = container.closest("form") || container.closest('section, article, dialog, [role="dialog"], [role="region"]') || document;
    const remaining = Array.from(scope.querySelectorAll("input"))
      .filter((input) => !used.has(input) && input.form === months[0].form && eligible(input, monthTypes));
    const from = remaining.filter((input) => inputHasLabel(input, "từ tháng"));
    const to = remaining.filter((input) => inputHasLabel(input, "đến tháng"));
    const hasParticipationPeriod = from.length === 1 && to.length === 1 && from[0] !== to[0];
    return {
      fields: { months, salaries, hasParticipationPeriod, from: from[0], to: to[0] },
      diagnostics: {
        ...diagnostics,
        layout,
        visibleMonthCount: monthCount,
        visibleSalaryCount: monthCount,
        monthCount,
        salaryCount: monthCount,
        periodCount: new Set([...from, ...to]).size,
        monthControls: months.map(monthControl),
      },
    };
  }

  function prepare(input, value, kind, field) {
    if (kind === "month" && input.type === "month") {
      const [month, year] = value.split("/");
      value = `${year}-${month}`;
    }
    const entry = { input, value, expected: value, kind, field };
    if (retainsValue(entry)) {
      return entry;
    }
    const probe = input.cloneNode(false);
    const candidates = [value];
    if (kind === "salary" && input.type !== "number" && /^[0-9]+$/.test(value)) {
      const grouped = value.replace(/\B(?=(?:[0-9]{3})+$)/g, ".");
      if (grouped !== value) {
        candidates.push(grouped, grouped.replaceAll(".", ","), grouped.replaceAll(".", " "));
      }
    }
    for (const candidate of candidates) {
      probe.value = candidate;
      if (probe.value === candidate && probe.validity.valid
        && (input.type === "number" || input.type === "month"
          || ((probe.maxLength < 0 || candidate.length <= probe.maxLength)
            && (probe.minLength < 0 || candidate.length >= probe.minLength)))) {
        return { ...entry, value: candidate };
      }
    }
    return { field };
  }

  function retainsValue({ input, expected, kind }) {
    if (!input.isConnected) {
      return false;
    }
    if (input.value === expected) {
      return true;
    }
    if (kind === "month" && input.type !== "month") {
      const match = /^(0?[1-9]|1[0-2])\/([0-9]{4})$/.exec(input.value);
      return Boolean(match && `${match[1].padStart(2, "0")}/${match[2]}` === expected);
    }
    // A currency mask may insert thousands separators after a valid numeric write.
    return kind === "salary" && /^[0-9]+$/.test(expected)
      && /^[0-9]{1,3}([., \u00a0])[0-9]{3}(?:\1[0-9]{3})*$/.test(input.value)
      && input.value.replace(/[.,\s]/gu, "") === expected;
  }

  function assignValue(entry) {
    valueSetter.call(entry.input, entry.value);
    entry.input.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      composed: true,
      inputType: "insertReplacementText",
      data: entry.value,
    }));
  }

  async function waitFor(check, timeout) {
    const deadline = performance.now() + timeout;
    do {
      const ready = check();
      if (ready) {
        return ready;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    } while (performance.now() < deadline);
    return check();
  }

  async function commitPicker(entry, picker, canWrite) {
    if (picker.matches("nz-range-picker, .ant-picker-range")) {
      return false;
    }
    const input = entry.input;
    const openPanel = (panel) => panel.isConnected && !panel.closest("[aria-hidden='true']") && visible(panel);
    const panels = () => Array.from(document.querySelectorAll(".ant-picker-dropdown")).filter(openPanel);
    const previouslyOpen = new Set(panels());
    const pickerBounds = picker.getBoundingClientRect();
    const focusedPanel = document.activeElement === input && picker.matches(".ant-picker-focused")
      && previouslyOpen.size === 1 && Array.from(previouslyOpen).find((candidate) => {
        const bounds = candidate.getBoundingClientRect();
        const nearEdge = Math.min(Math.abs(bounds.top - pickerBounds.bottom), Math.abs(bounds.bottom - pickerBounds.top));
        return nearEdge <= 24 && bounds.right > pickerBounds.left && bounds.left < pickerBounds.right;
      });
    input.click();
    const panel = await waitFor(() => {
      if (document.activeElement !== input) {
        return null;
      }
      const links = [input, picker].flatMap((element) => ["aria-controls", "aria-owns"]
        .flatMap((attribute) => (element.getAttribute(attribute) || "").split(/\s+/u).filter(Boolean))
        .map((id) => document.getElementById(id)).filter(Boolean));
      const scoped = panels().filter((candidate) => candidate === focusedPanel || !previouslyOpen.has(candidate)
        || links.some((link) => link.contains(candidate) || candidate.contains(link)));
      return scoped.length === 1 ? scoped[0] : null;
    }, 400);
    if (!panel || !canWrite()) {
      return false;
    }

    const previousValue = input.value;
    const rollbackDisplay = () => {
      if (canWrite() && input.value === entry.value) {
        valueSetter.call(input, previousValue);
      }
      return false;
    };
    assignValue(entry);
    await Promise.resolve();
    if (openPanel(panel)) {
      if (document.activeElement !== input || !canWrite()) {
        return rollbackDisplay();
      }
      // The picker handles Enter on this input's keyup. No keydown or form event is sent.
      input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter" }));
    }
    const closed = () => !openPanel(panel);
    let didClose = await waitFor(closed, 400);
    if (!didClose && document.activeElement === input && canWrite()) {
      input.blur();
      didClose = await waitFor(closed, 160);
      if (!didClose && canWrite()) {
        // The toolbar popup can hold focus while the document's active element changes.
        input.dispatchEvent(new FocusEvent("focusout", { relatedTarget: null }));
        didClose = await waitFor(closed, 200);
      }
    }
    const retained = didClose && await waitFor(() => retainsValue(entry), 120);
    return retained && canWrite() ? true : rollbackDisplay();
  }

  const identity = readIdentity();
  if (action === "dropdown-target") {
    if (!identity.cccd) return { status: identity.status };
    if (request?.cccd !== identity.cccd) return { status: "cccd-changed" };
    if (!["provinceScope", "kcnKcx"].includes(request?.field)) return { status: "invalid-field" };
    const report = findFields();
    const section = report.fields ? benefitSection(report.fields) : null;
    if (!section) return { status: "missing" };

    let requested;
    let control;
    if (request.field === "provinceScope") {
      requested = readProvinceScope(section);
      if (!requested) return { status: "source-missing" };
      control = findProvinceScope(section);
    } else {
      if (typeof request.value !== "string" || !request.value.trim()) {
        return { status: "source-missing" };
      }
      requested = request.value.trim();
      if (!["có", "không"].includes(normalized(requested))) {
        return { status: "invalid-value" };
      }
      control = findKcnKcx(section);
    }
    if (!control) return { status: "missing" };
    const { host, trigger, search } = control;
    const target = normalized(requested);
    if (normalized(selectionText(trigger)) === target) {
      return { status: "selected", value: requested };
    }
    if (!trigger.isConnected || !host.contains(trigger) || !host.contains(search)
      || !visible(trigger) || isDisabled(search) || host.matches(".ant-select-disabled")
      || host.closest("[inert], [aria-hidden='true']")) {
      return { status: "unavailable" };
    }

    const antSelect = trigger.closest(".ant-select") || host;
    const isOpen = antSelect.matches(".ant-select-open") || host.matches(".ant-select-open")
      || [host, antSelect, trigger, search].some((element) => element.getAttribute("aria-expanded") === "true");
    if (!isOpen) {
      return { ...dropdownClickPoint(trigger), stage: "trigger" };
    }

    const panelSelector = ".ant-select-dropdown";
    const panels = Array.from(document.querySelectorAll(panelSelector))
      .filter((panel) => visible(panel) && !panel.closest("[aria-hidden='true']"));
    const links = [host, antSelect, trigger, search].flatMap((element) => ["aria-controls", "aria-owns"]
      .flatMap((attribute) => (element.getAttribute(attribute) || "").split(/\s+/u).filter(Boolean))
      .map((id) => document.getElementById(id)).filter(Boolean));
    let panel;
    if (links.length) {
      const linked = panels.filter((item) => links.some((link) => link.contains(item) || item.contains(link)));
      if (linked.length > 1) return { status: "ambiguous-options" };
      panel = linked[0];
    }
    if (!panel && panels.length === 1) {
      panel = panels[0];
    } else if (!panel) {
      const origin = trigger.getBoundingClientRect();
      const nearby = panels.filter((item) => {
        const bounds = item.getBoundingClientRect();
        const gap = Math.min(Math.abs(bounds.top - origin.bottom), Math.abs(bounds.bottom - origin.top));
        return gap <= 32 && bounds.right > origin.left && bounds.left < origin.right;
      });
      if (nearby.length > 1) return { status: "ambiguous-options" };
      panel = nearby[0];
    }
    if (!panel) return { status: "waiting-option" };

    const matching = Array.from(panel.querySelectorAll(".ant-select-item-option, [role='option']"))
      .filter((item) => item.closest(panelSelector) === panel && visible(item)
        && normalized((item.querySelector(".ant-select-item-option-content") || item).innerText) === target);
    if (matching.length > 1) return { status: "ambiguous-options" };
    if (!matching.length) return { status: "waiting-option" };
    const option = matching[0];
    if (option.matches(".ant-select-item-option-disabled, [disabled]") || isDisabled(option)) {
      return { status: "unavailable" };
    }
    return { ...dropdownClickPoint(option), stage: "option", value: requested };
  }

  if (action === "scan") {
    const report = identity.cccd ? findFields() : null;
    const benefit = report?.fields ? benefitSection(report.fields) : null;
    return {
      cccd: identity.cccd,
      status: identity.cccd ? (report.fields ? "ready" : "missing-fields") : identity.status,
      hasParticipationPeriod: Boolean(report?.fields?.hasParticipationPeriod),
      hasProvinceScope: Boolean(benefit && findProvinceScope(benefit)),
      provinceScope: benefit ? readProvinceScope(benefit) : null,
      hasKcnKcx: Boolean(benefit && findKcnKcx(benefit)),
      diagnostics: {
        ...(report?.diagnostics || emptyDiagnostics()),
        hasProvinceScope: Boolean(benefit && findProvinceScope(benefit)),
        hasKcnKcx: Boolean(benefit && findKcnKcx(benefit)),
      },
    };
  }
  if (action !== "fill") {
    throw new Error("Thao tác không hợp lệ.");
  }

  const result = (status, filled = 0, field, periodSkipped = false) => ({
    cccd: identity.cccd,
    status,
    filled,
    ...(field ? { field } : {}),
    ...(periodSkipped ? { periodSkipped } : {}),
  });
  if (!identity.cccd) {
    return result(identity.status);
  }
  if (request?.cccd !== identity.cccd) {
    return result("cccd-changed");
  }
  const { cccd, months, salaries, fromMonth, toMonth } = request;
  const includesPeriod = fromMonth !== undefined || toMonth !== undefined;
  const validList = (values, format) => Array.isArray(values) && values.length === monthCount
    && Array.from(values).every((value) => typeof value === "string" && format.test(value));
  const validPeriod = typeof fromMonth === "string" && monthFormat.test(fromMonth)
    && typeof toMonth === "string" && monthFormat.test(toMonth);
  if (!validList(months, monthFormat) || !validList(salaries, salaryFormat) || (includesPeriod && !validPeriod)) {
    return result("invalid-data");
  }

  const { fields } = findFields();
  if (!fields) {
    return result("missing-fields");
  }
  const periodSkipped = includesPeriod && !fields.hasParticipationPeriod;
  const assignments = [
    ...fields.months.map((input, index) => prepare(input, months[index], "month", `months[${index}]`)),
    ...fields.salaries.map((input, index) => prepare(input, salaries[index], "salary", `salaries[${index}]`)),
  ];
  if (includesPeriod && fields.hasParticipationPeriod) {
    assignments.push(prepare(fields.from, fromMonth, "month", "fromMonth"));
    assignments.push(prepare(fields.to, toMonth, "month", "toMonth"));
  }
  const invalid = assignments.find((entry) => !entry.input);
  if (invalid) {
    return result("invalid-data", 0, invalid.field, periodSkipped);
  }

  const attempted = [];
  const pickerCacheKey = Symbol.for("csv-auto-fill.verified-month-pickers");
  const verifiedPickers = globalThis[pickerCacheKey] ??= new WeakMap();
  let changed = false;
  for (const entry of assignments) {
    const types = entry.kind === "month" ? monthTypes : salaryTypes;
    const canWrite = () => readIdentity().cccd === cccd && eligible(entry.input, types);
    if (!canWrite()) {
      break;
    }
    const picker = entry.kind === "month" ? zorroPicker(entry.input) : null;
    if (picker) {
      const verified = verifiedPickers.get(entry.input);
      if (!retainsValue(entry) || verified?.cccd !== cccd || verified?.expected !== entry.expected) {
        if (!await commitPicker(entry, picker, canWrite)) {
          verifiedPickers.delete(entry.input);
          continue;
        }
        verifiedPickers.set(entry.input, { cccd, expected: entry.expected });
      }
      attempted.push(entry);
      continue;
    }
    attempted.push(entry);
    if (retainsValue(entry)) {
      continue;
    }
    changed = true;
    assignValue(entry);
    if (entry.input.isConnected && readIdentity().cccd === cccd) {
      entry.input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await Promise.resolve();
  }
  if (changed) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const retained = attempted.filter(retainsValue);
  const failed = assignments.find((entry) => !retained.includes(entry));
  const filled = retained.length;
  const status = failed || readIdentity().cccd !== cccd ? "partial" : "filled";
  return result(status, filled, failed?.field, periodSkipped);
}

export async function handlePortalWorkflow(action, request = {}) {
  // This function is intentionally self-contained: Chrome serializes it into the portal tab.
  const normalize = (value) => String(value ?? "").replace(/\s+/gu, " ").trim().toLocaleLowerCase("vi-VN");
  const compact = (value) => normalize(value).replace(/[.\-\s]/gu, "");
  const visible = (element) => {
    if (!element?.isConnected || element.closest("[aria-hidden='true'], [inert]")) return false;
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.display !== "none" && style.visibility !== "hidden";
  };
  const write = (input, value) => {
    const setter = Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: value }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const query = String(request.query ?? "").trim();
  const queryCompact = compact(query);
  const exactText = (element, text) => normalize(element.textContent) === normalize(text);

  function searchInput() {
    const candidates = Array.from(document.querySelectorAll("input:not([type='hidden']), textarea"))
      .filter(visible)
      .filter((element) => !element.readOnly && !element.disabled)
      .filter((element) => /nhập từ (?:khoá|khóa) tìm kiếm/u.test(normalize(element.placeholder))
        || normalize(element.getAttribute("aria-label")).includes("mã hồ sơ"));
    return candidates.length === 1 ? candidates[0] : null;
  }

  function searchButton() {
    const candidates = Array.from(document.querySelectorAll("button, [role='button']"))
      .filter(visible)
      .filter((element) => exactText(element, "Tìm kiếm"));
    return candidates.length === 1 ? candidates[0] : null;
  }

  function searchResultCount() {
    return normalize(document.body.innerText).match(/tổng số\s*:\s*([\d.,]+)/u)?.[1] ?? null;
  }

  function onScreen(element) {
    if (!element?.isConnected || element.closest("[aria-hidden='true'], [inert]")) return false;
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height || box.right <= 0 || box.bottom <= 0
      || box.left >= window.innerWidth || box.top >= window.innerHeight) return false;
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    }
    return true;
  }

  function caseListReady() {
    if (!/\/xu-ly-ho-so\/?$/iu.test(window.location.pathname)) return false;
    const input = searchInput();
    const button = searchButton();
    return Boolean(input && button && onScreen(input) && onScreen(button));
  }

  function caseListNavItem() {
    const navRoots = Array.from(document.querySelectorAll(
      "nav, aside, [role='navigation'], .ant-menu, .ant-layout-sider, [class*='sidebar'], [class*='side-menu']"
    )).filter(onScreen);
    const routeLinks = Array.from(new Set(navRoots.flatMap((root) => Array.from(root.querySelectorAll("a[href]")))))
      .filter(onScreen)
      .filter((element) => {
        try {
          return /\/xu-ly-ho-so\/?$/iu.test(new URL(element.href, window.location.href).pathname);
        } catch {
          return false;
        }
      });
    if (routeLinks.length === 1) return routeLinks[0];

    const exact = (element) => [element.innerText, element.getAttribute("aria-label"), element.getAttribute("title")]
      .some((text) => normalize(text) === "xử lý hồ sơ");
    const candidates = Array.from(document.querySelectorAll(
      "a, button, li, .ant-menu-item, [role='menuitem'], [onclick], [tabindex], [aria-label], [title]"
    )).filter(onScreen).filter(exact);
    let actionable = Array.from(new Set(candidates.map((element) =>
      element.closest("a, button, .ant-menu-item, [role='menuitem'], [onclick], [tabindex], li") || element)));
    actionable = actionable.filter((element) => !actionable.some((other) => other !== element && element.contains(other)));
    if (!actionable.length) {
      actionable = Array.from(document.querySelectorAll("li")).filter(onScreen).filter(exact);
    }
    const inNavigation = actionable.filter((element) => navRoots.some((root) => root === element || root.contains(element)));
    if (inNavigation.length === 1) return inNavigation[0];
    if (inNavigation.length > 1) {
      const menuItems = inNavigation.filter((element) => element.matches(".ant-menu-item, [role='menuitem'], a[href]"));
      if (menuItems.length === 1) return menuItems[0];
      return null;
    }

    const sidebarLimit = Math.min(360, Math.max(220, window.innerWidth * 0.22));
    const inSidebar = actionable.filter((element) => element.getBoundingClientRect().left < sidebarLimit);
    if (!inSidebar.length) return null;
    const leftmost = Math.min(...inSidebar.map((element) => element.getBoundingClientRect().left));
    const closest = inSidebar.filter((element) => Math.abs(element.getBoundingClientRect().left - leftmost) < 2);
    return closest.length === 1 ? closest[0] : null;
  }

  function matchingRows() {
    if (!query) return [];
    const isCccd = /^\d{12}$/.test(queryCompact);
    const rowSelector = "tr, [role='row'], .ant-table-row";
    const candidates = Array.from(document.querySelectorAll(rowSelector)).filter(visible);
    const matches = (row) => {
      const rowText = compact(row.textContent);
      if (isCccd) return new RegExp(`cccd:\\s*${queryCompact}(?!\\d)`, "u").test(rowText);
      if (!rowText.includes(queryCompact)) return false;
      return Array.from(row.querySelectorAll("*"))
        .some((element) => visible(element) && compact(element.textContent) === queryCompact);
    };
    const matched = candidates.filter(matches);
    return matched.filter((row) => !matched.some((nested) => nested !== row && row.contains(nested)));
  }

  function resultLink(row) {
    const links = Array.from(row.querySelectorAll("a")).filter(visible);
    const exact = links.filter((link) => compact(link.textContent) === queryCompact
      || Array.from(link.querySelectorAll("*")).some((element) => compact(element.textContent) === queryCompact));
    if (exact.length === 1) return exact[0];

    const table = row.closest("table");
    const headers = table ? Array.from(table.querySelectorAll("thead th")) : [];
    const caseColumn = headers.findIndex((header) => normalize(header.textContent) === "mã hồ sơ");
    if (caseColumn >= 0) {
      const cells = row.cells ? Array.from(row.cells) : Array.from(row.querySelectorAll("[role='cell'], td"));
      const caseCell = cells[caseColumn];
      const caseLinks = caseCell ? Array.from(caseCell.querySelectorAll("a")).filter(visible) : [];
      if (caseLinks.length === 1) return caseLinks[0];
      const caseTarget = caseCell && Array.from(caseCell.querySelectorAll("*"))
        .filter(visible)
        .find((element) => /^[a-z]\d{2}(?:\.\d{2}){2}\.\d-.+$/iu.test(normalize(element.textContent)));
      if (caseTarget) return caseTarget.closest("a, button, [role='link'], [role='button']") || caseTarget;
    }

    const codeLinks = links.filter((link) => /^[a-z]\d{2}(?:\.\d{2}){2}\.\d-.+$/iu.test(normalize(link.textContent)));
    return codeLinks.length === 1 ? codeLinks[0] : null;
  }

  function createButton() {
    const label = "tạo bảng tính hưởng tctn";
    const textMatches = Array.from(document.querySelectorAll("*"))
      .filter(visible)
      .filter((element) => normalize(element.textContent).includes(label));
    const deepest = textMatches.filter((element) =>
      !textMatches.some((other) => other !== element && element.contains(other)));
    if (deepest.length === 1) {
      const target = deepest[0].closest("button, a, [role='button'], [tabindex], [onclick]") || deepest[0];
      return visible(target) ? target : null;
    }

    const accessible = Array.from(document.querySelectorAll("button, a, [role='button'], [aria-label], [title], [data-tooltip]"))
      .filter(visible)
      .filter((element) => [element.textContent, element.getAttribute("title"), element.getAttribute("aria-label"), element.getAttribute("data-tooltip")]
        .map(normalize).join(" ").includes(label));
    const actionable = accessible.filter((element) =>
      !accessible.some((other) => other !== element && element.contains(other)));
    return actionable.length === 1 ? actionable[0] : null;
  }

  function bhtnTab() {
    const exact = (element) => normalize(element.textContent) === "thông tin đóng bhtn";
    const navLists = Array.from(document.querySelectorAll(".ant-tabs-nav-list")).filter(visible);
    const scopedTabs = navLists.flatMap((list) =>
      Array.from(list.querySelectorAll("[role='tab']")).filter(visible).filter(exact));
    if (scopedTabs.length === 1) return scopedTabs[0];

    const matchingLists = navLists.filter((list) => {
      const labels = Array.from(list.querySelectorAll("[role='tab']"))
        .filter(visible).map((tab) => normalize(tab.textContent));
      return ["thông tin chung", "thành phần hồ sơ", "thông tin đóng bhtn", "quá trình xử lý"]
        .every((label) => labels.includes(label));
    });
    if (matchingLists.length === 1) {
      const target = Array.from(matchingLists[0].querySelectorAll("[role='tab']"))
        .filter(visible).find(exact);
      if (target) return target;
    }

    const roleTabs = Array.from(document.querySelectorAll("[role='tab']"))
      .filter(visible).filter(exact);
    if (roleTabs.length === 1) return roleTabs[0];
    if (roleTabs.length > 1) return null;
    const candidates = Array.from(document.querySelectorAll("*"))
      .filter(visible)
      .filter(exact);
    const deepest = candidates.filter((element) =>
      !candidates.some((other) => other !== element && element.contains(other)));
    return deepest.length === 1 ? deepest[0] : null;
  }

  function tabIsSelected(tab) {
    for (let element = tab, depth = 0; element && depth < 4; element = element.parentElement, depth += 1) {
      if (element.getAttribute("aria-selected") === "true"
        || element.getAttribute("aria-current") === "page"
        || element.classList.contains("ant-tabs-tab-active")
        || element.classList.contains("active")) return true;
    }
    return false;
  }

  function clickPoint(element) {
    const bounds = element.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return null;
    const hit = document.elementFromPoint(x, y);
    return {
      x,
      y,
      hitTag: hit?.tagName?.toLowerCase() ?? "none",
      hitClass: typeof hit?.className === "string" ? hit.className.slice(0, 100) : "",
      hitInsideTarget: Boolean(hit && (element.contains(hit) || hit.contains(element))),
    };
  }

  if (action === "show-success") {
    const previous = document.getElementById("bhtn-extension-success-notice");
    previous?.remove();
    const host = document.createElement("div");
    host.id = "bhtn-extension-success-notice";
    host.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;pointer-events:none;";
    const shadow = host.attachShadow({ mode: "open" });
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Thành công tất cả các hồ sơ";
    button.setAttribute("aria-label", "Thành công tất cả các hồ sơ; nhấn để đóng thông báo");
    button.style.cssText = "pointer-events:auto;border:0;border-radius:14px;padding:18px 28px;color:#fff;background:#17624b;box-shadow:0 14px 42px rgba(0,0,0,.28);font:700 20px/1.35 system-ui,sans-serif;cursor:pointer;";
    button.addEventListener("click", () => host.remove(), { once: true });
    shadow.append(button);
    document.documentElement.append(host);
    return { status: "success-notice-shown" };
  }

  if (action === "prepare-search") {
    const input = searchInput();
    if (!query || !input || !caseListReady()) return { status: "search-missing" };
    input.focus();
    input.select();
    if (document.activeElement !== input) return { status: "search-missing" };
    if (request.useDomInput) write(input, query);
    return { status: "search-input-ready" };
  }
  if (action === "submit-search") {
    const input = searchInput();
    if (!input || input.value !== query) return { status: "search-input-changed" };
    input.blur();
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (searchInput()?.value !== query) return { status: "search-input-changed" };
    const button = searchButton();
    if (!button || button.matches(":disabled, [aria-disabled='true'], .ant-btn-loading, .ant-btn-disabled")) {
      return { status: "search-disabled" };
    }
    button.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    const point = clickPoint(button);
    if (!point || !button.contains(document.elementFromPoint(point.x, point.y))) {
      return { status: "search-obscured" };
    }
    if (request.useDomInput) {
      button.click();
      return { status: "search-clicked" };
    }
    return { status: "search-click-needed", x: point.x, y: point.y };
  }
  if (action === "find-result") {
    if (searchInput()?.value !== query) return { status: "search-input-changed" };
    if (Array.from(document.querySelectorAll(".ant-table-wrapper .ant-spin-spinning, [aria-busy='true']")).some(visible)) return { status: "loading" };
    const rows = matchingRows();
    if (rows.length > 1) return { status: "ambiguous" };
    if (!rows.length) return { status: "missing-result", count: searchResultCount() };
    if (!resultLink(rows[0])) return { status: "link-missing" };
    return { status: "found" };
  }
  if (action === "open-result") {
    if (searchInput()?.value !== query) return { status: "search-input-changed" };
    const rows = matchingRows();
    if (rows.length !== 1) return { status: "missing-result", message: "Không tìm thấy đúng một dòng hồ sơ." };
    const link = resultLink(rows[0]);
    if (!link) return { status: "open-missing", message: "Không nhận diện được liên kết trong cột Mã hồ sơ." };
    link.click();
    return { status: "opening" };
  }
  if (action === "create-ticket-target") {
    const button = createButton();
    if (!button) return { status: "create-missing" };
    const target = button.closest("button, a, [role='button'], [tabindex], [onclick]") || button;
    const point = clickPoint(target);
    return point ? { status: "create-click-needed", ...point } : { status: "create-offscreen" };
  }
  if (action === "case-list-target") {
    document.getElementById("bhtn-extension-success-notice")?.remove();
    if (caseListReady()) return { status: "case-list-ready" };
    const item = caseListNavItem();
    if (!item) return { status: "case-list-nav-missing" };
    const target = item.closest("a, button, li, [role='menuitem'], [onclick], [tabindex]") || item;
    const point = clickPoint(target);
    if (!point) return { status: "case-list-nav-offscreen" };
    if (!point.hitInsideTarget) return { status: "case-list-nav-obscured", ...point };
    return { status: "case-list-nav-click-needed", ...point };
  }
  if (action === "save-contribution-target" || action === "save-information-target") {
    const tab = bhtnTab();
    if (!tab || !tabIsSelected(tab)) return { status: "save-tab-inactive" };
    const panelId = tab.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    const targetLabel = action === "save-contribution-target" ? "lưu thông tin mức đóng" : "lưu thông tin";
    const findButtons = (root) => {
      const selector = "button, [role='button'], a[tabindex], [onclick]";
      return Array.from(root.querySelectorAll(selector)).filter(visible).filter((element) => {
        const labels = [element.innerText, element.getAttribute("aria-label"), element.getAttribute("title"), element.getAttribute("data-tooltip")]
          .map((text) => normalize(text).replace(/^[+＋]\s*/u, ""));
        return labels.includes(targetLabel);
      });
    };
    let buttons = findButtons(panel || document);
    if (!buttons.length && panel) buttons = findButtons(document);
    if (!buttons.length) return { status: "save-missing" };
    if (buttons.length !== 1) return { status: "save-ambiguous", count: buttons.length };
    let button = buttons[0];
    const disabled = (element) => element.disabled === true
      || element.getAttribute("aria-disabled") === "true"
      || element.classList.contains("ant-btn-disabled");
    if (disabled(button)) return { status: "save-disabled" };
    button.scrollIntoView({ block: "center", inline: "center" });
    buttons = findButtons(panel || document);
    if (!buttons.length && panel) buttons = findButtons(document);
    if (buttons.length !== 1) return { status: buttons.length ? "save-ambiguous" : "save-missing" };
    button = buttons[0];
    if (disabled(button)) return { status: "save-disabled" };
    const point = clickPoint(button);
    if (!point) return { status: "save-offscreen" };
    if (!point.hitInsideTarget) return { status: "save-obscured", ...point };
    return { status: "save-click-needed", ...point };
  }
  if (action === "bhtn-tab-target") {
    const tab = bhtnTab();
    if (!tab) return { status: "tab-missing" };
    if (tabIsSelected(tab)) return { status: "tab-open" };
    const target = tab.closest(".ant-tabs-tab") || tab;
    const point = clickPoint(target);
    return point ? { status: "tab-click-needed", ...point } : { status: "tab-offscreen" };
  }
  throw new Error("Thao tác không hợp lệ.");
}
