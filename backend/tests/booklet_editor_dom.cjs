// 소책자 시험용 가짜 화면. pdf-editor/index.html에 실제로 있는 칸의 처음 값과 범위를 읽어 만든다.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(ROOT, 'pdf-editor/index.html'), 'utf8');

function readControls() {
  const controls = new Map();
  const attribute = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
  for (const [tag, name] of html.matchAll(/<(\w+)\b[^>]*\sid="[^"]+"[^>]*>/g)) {
    const id = attribute(tag, 'id');
    const at = html.indexOf(tag);
    const node = {
      id, type: name === 'input' ? attribute(tag, 'type') || 'text' : name, hidden: /\shidden[\s>]/.test(tag), disabled: false,
      value: attribute(tag, 'value') ?? '', min: attribute(tag, 'min') ?? '', max: attribute(tag, 'max') ?? '',
      checked: /\schecked[\s>]/.test(tag), dataset: {}, style: {}, textContent: '', clicks: 0,
      classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
      click() { this.clicks += 1; }, dispatchEvent() { return true; }, addEventListener() {}, setAttribute() {}, append() {}
    };
    if (name === 'select') {
      const body = html.slice(at, html.indexOf('</select>', at));
      const options = [...body.matchAll(/<option\b([^>]*)>/g)].map(match => ({
        value: match[1].match(/value="([^"]*)"/)?.[1] ?? '', chosen: /\bselected\b/.test(match[1]), disabled: false
      }));
      let value = (options.find(option => option.chosen) || options[0])?.value ?? '';
      Object.defineProperties(node, {
        value: { get: () => value, set: next => { value = options.some(option => option.value === String(next)) ? String(next) : ''; } },
        selectedIndex: { get: () => options.findIndex(option => option.value === value) }
      });
      node.querySelector = selector => options.find(option => selector.includes(`"${option.value}"`)) || null;
    }
    if (!controls.has(id)) controls.set(id, node);
  }
  return controls;
}

// 화면에서 만들어지는 미리보기 한 면. 그린 그림과 글자를 적어 둔다.
function fakeCanvas() {
  const calls = { images: [], texts: [], lines: [] };
  let pen = null;
  const context = {
    save() {}, restore() {}, fillRect() {}, strokeRect() {}, beginPath() {}, stroke() {}, setLineDash() {},
    moveTo(x, y) { pen = [x, y]; }, lineTo(x, y) { calls.lines.push([...pen, x, y]); },
    drawImage(...values) { calls.images.push(values); }, fillText(...values) { calls.texts.push(values); }
  };
  return { width: 0, height: 0, dataset: {}, calls, getContext: () => context };
}

function openBooklet({ pages = [], paper = { pw: 457, ph: 305 }, marks = null, margins = null } = {}) {
  const controls = readControls();
  const context = {
    console, nup: 2, showBorder: false, parsedPages: pages, invalidatePdfLayoutPreview() {}, schedulePreview() {},
    isBookletLayoutActive: () => true, getPageSrc: page => page.source, renderDividerCanvas: (content, width, height) => ({ width, height, divider: true }),
    getSettings: () => ({ ...paper, mh: 0, mv: 0, gp: 0 }),
    document: { getElementById: id => controls.get(id) || null, createElement: fakeCanvas, querySelectorAll: () => [] },
    Event: class { constructor(type) { this.type = type; } }
  };
  context.window = context;
  if (marks) context.PdfPrintMarks = { settings: () => marks };
  if (margins) context.PdfEditorLayoutExport = { layoutMargins: () => margins };
  vm.createContext(context);
  for (const name of ['booklet-geometry', 'booklet-settings']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, `js/pdf-editor/${name}.js`), 'utf8'), context, { filename: name });
  }
  return { context, api: context.PdfBooklet, controls, set: (id, value) => {
    const node = controls.get(id);
    if (typeof value === 'boolean') node.checked = value; else node.value = value;
  } };
}

const POINTS = 72 / 25.4;
// 가로·세로가 mm인 원본 한 쪽. 화소는 mm의 열 배로 둔다.
function sourcePage(width, height, more = {}) {
  return {
    pageType: 'pdf', excluded: false, rotation: 0, source: { width: width * 10, height: height * 10 },
    pdfPage: { rotate: 0, getViewport: () => ({ width: width * POINTS, height: height * POINTS }) }, ...more
  };
}

module.exports = { openBooklet, sourcePage };
