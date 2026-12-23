// 합치기와 페이지 골라 저장은 120MB까지 브라우저 안에서 끝낸다. 도구 화면이 넘겨받는 onRun을 그대로 실행한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const MB = 1024 * 1024;

let broken = '';
class Doc {
  constructor(pages = []) { this.pages = pages; }
  static async create() { return new Doc(); }
  getPageIndices() { return this.pages.map((_, index) => index); }
  async copyPages(source, indices) { return indices.map(index => source.pages[index]); }
  addPage(page) { this.pages.push(page); }
  async save() { return this.pages.join(','); }
}
const tools = {};
const server = [];
const context = {
  Blob: class { constructor([bytes]) { this.bytes = bytes; } },
  window: {
    PdfToolPanel: {
      create: (host, options) => { tools[host] = options; return { form: { addEventListener() {} } }; },
      library: async () => ({ PDFDocument: Doc }),
      loadPdfLib: async file => {
        if (file.name === broken) throw new Error('손상');
        if (file.locked) throw Object.assign(new Error(`${file.name}: 암호가 걸린 PDF입니다.`), { askAgain: true });
        return new Doc(file.pages);
      },
      openPdf: null, esc: String, size: String, baseName: file => file.name.replace('.pdf', '')
    },
    PdfServerJobs: { run: async (...args) => { server.push(args.slice(0, 3)); return 'server'; } }
  }
};
vm.runInNewContext(fs.readFileSync('js/pdf-suite/tools.js', 'utf8'), context);
const list = context.window.PdfSuiteTools.list;
for (const id of ['merge', 'extract']) list.find(tool => tool.id === id).mount(id);

const file = (name, size, ...pages) => ({ name, size, pages });
async function run(id, files, value = '') {
  let result;
  await tools[id].onRun({ files, file: files[0], value: () => value, progress() {}, done: output => { result = output; } });
  return result;
}

(async () => {
  const a = file('a.pdf', MB, 'a1', 'a2', 'a3');
  const b = file('b.pdf', MB, 'b1');
  let result = await run('merge', [b, a]);
  assert.equal(result.output.bytes, 'b1,a1,a2,a3', '목록 순서대로 잇는다');
  result = await run('extract', [a], '3, 1-2, 2');
  assert.equal(result.output.bytes, 'a3,a1,a2', '적은 순서를 지키고 겹친 쪽은 한 번만 넣는다');
  assert.equal(server.length, 0, '작은 파일은 서버로 보내지 않는다');

  await assert.rejects(run('extract', [a], '2-9'), /3쪽까지/);
  await assert.rejects(run('extract', [a], '3-1'), /쪽 번호를 다시/);
  await assert.rejects(run('merge', [a, { ...b, locked: true }]), /b\.pdf: 암호/);
  assert.equal(server.length, 0, '사람이 고칠 문제는 서버로 넘기지 않는다');

  broken = 'b.pdf';
  assert.equal((await run('merge', [a, b])).output, 'server');
  assert.equal((await run('merge', [file('c.pdf', 120 * MB), a])).output, 'server');
  assert.equal((await run('extract', [file('d.pdf', 121 * MB)], '1 - 2')).output, 'server');
  assert.deepEqual(server.map(([id]) => id), ['merge', 'merge', 'extract']);
  assert.equal(server[2][2].pages, '1-2');
  console.log('pdf suite local first behavior passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
