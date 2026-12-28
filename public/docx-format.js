// Đọc phần lý thuyết của tệp Word giữ nguyên trình bày: phông chữ, cỡ chữ, màu chữ, tô nền, canh lề, thụt lề, giãn dòng, danh sách, bảng.
// Chỉ dùng cho phần kiến thức (trước "PHẦN B / LUYỆN TẬP"); phần câu hỏi vẫn đọc bằng cách cũ. Lỗi ở đâu thì trả null để dùng cách cũ.
async function docxTheory(file, images, ...isStart) {
  try {
    if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const X = async p => { const f = zip.file(p); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
    const [doc, num, sty, relDoc] = [await X('word/document.xml'), await X('word/numbering.xml'), await X('word/styles.xml'), await X('word/_rels/document.xml.rels')];
    if (!doc) return null;
    const kids = (n, name) => n ? [...n.children].filter(c => c.nodeName === name) : [], one = (n, name) => kids(n, name)[0] || null;
    const at = (n, a) => n?.getAttribute(a), val = n => at(n, 'w:val');
    const on = n => n && !/^(0|false|off|none)$/i.test(val(n) ?? 'true');
    // Phông chữ theo giao diện (theme) của Word: Calibri, Cambria…
    const th = await X('word/theme/theme1.xml'), themeFont = k => at(th?.getElementsByTagName('a:' + k + 'Font')[0]?.getElementsByTagName('a:latin')[0], 'typeface');
    const TF = { minor: themeFont('minor'), major: themeFont('major') };

    // Kiểu (style) và phép kế thừa
    const styles = {};
    for (const s of sty?.getElementsByTagName('w:style') || []) styles[at(s, 'w:styleId')] = { base: val(one(s, 'w:basedOn')), pPr: one(s, 'w:pPr'), rPr: one(s, 'w:rPr') };
    const dd = one(sty?.documentElement, 'w:docDefaults');
    const chain = id => { const out = []; for (let i = 0, s = styles[id]; s && i < 12; i++, s = styles[s.base]) out.unshift(s); return out; };
    const normal = Object.keys(styles).find(k => /^(Normal|Binhthng|Mcnh)$/i.test(k)) || 'Normal';

    // Danh sách
    const absFmt = {}, absStart = {}, numAbs = {};
    for (const a of num?.getElementsByTagName('w:abstractNum') || []) for (const l of kids(a, 'w:lvl')) {
      absFmt[at(a, 'w:abstractNumId') + '|' + at(l, 'w:ilvl')] = val(one(l, 'w:numFmt'));
      absStart[at(a, 'w:abstractNumId') + '|' + at(l, 'w:ilvl')] = Number(val(one(l, 'w:start')) || 1);
    }
    for (const n of num?.getElementsByTagName('w:num') || []) numAbs[at(n, 'w:numId')] = val(one(n, 'w:abstractNumId'));
    const fmtOf = (id, lvl) => absFmt[numAbs[id] + '|' + lvl] || 'decimal';
    const LS = { decimal: 'decimal', upperLetter: 'upper-alpha', lowerLetter: 'lower-alpha', upperRoman: 'upper-roman', lowerRoman: 'lower-roman' };

    // Hình
    const rels = {};
    for (const r of relDoc?.getElementsByTagName('Relationship') || []) rels[at(r, 'Id')] = at(r, 'Target');
    const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' };
    let nimg = 0; const pending = new Map();
    const imageToken = id => {
      const t = rels[id]; if (!t) return '';
      if (pending.has(id)) return pending.get(id).tok;
      const ext = t.split('.').pop().toLowerCase(), key = 'f' + (++nimg) + Math.random().toString(36).slice(2, 5);
      const job = (async () => {
        const f = zip.file('word/' + t.replace(/^\/?(word\/)?/, '')); if (!f || !MIME[ext]) return;
        try { images[key] = await shrink(`data:${MIME[ext]};base64,` + await f.async('base64')); } catch {}
      })();
      pending.set(id, { tok: `[[img:${key}]]`, job });
      return pending.get(id).tok;
    };

    // Thuộc tính chữ, đoạn
    const color = v => v && v !== 'auto' && /^[0-9a-f]{6}$/i.test(v) ? '#' + v : '';
    const HL = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff' };
    const runProps = list => {
      const p = {};
      for (const r of list) {
        if (!r) continue;
        const f = one(r, 'w:rFonts');
        if (f) { const tn = at(f, 'w:asciiTheme') || at(f, 'w:hAnsiTheme'); p.font = at(f, 'w:ascii') || at(f, 'w:hAnsi') || (tn && TF[/^major/.test(tn) ? 'major' : 'minor']) || at(f, 'w:eastAsia') || at(f, 'w:cs') || p.font; }
        const sz = one(r, 'w:sz'); if (sz) p.size = Number(val(sz)) / 2;
        const c = one(r, 'w:color'); if (c) p.color = color(val(c)) || '';
        for (const [k, tag] of [['b', 'w:b'], ['i', 'w:i'], ['s', 'w:strike']]) { const e = one(r, tag); if (e) p[k] = on(e); }
        const u = one(r, 'w:u'); if (u) p.u = on(u);
        const va = one(r, 'w:vertAlign'); if (va) p.va = val(va);
        const h = one(r, 'w:highlight'); if (h) p.bg = HL[val(h)] || '';
        const sh = one(r, 'w:shd'); if (sh && !h) p.bg = color(at(sh, 'w:fill')) || '';
      }
      return p;
    };
    const runStyle = p => {
      const s = [];
      if (p.font) s.push(`font-family:'${p.font.replace(/[^\p{L}\d \-]/gu, '')}',${/times|cambria|georgia|garamond|palatino|serif/i.test(p.font) ? 'serif' : /courier|consolas|mono/i.test(p.font) ? 'monospace' : 'sans-serif'}`);
      if (p.size) s.push(`font-size:${p.size}pt`);
      if (p.color) s.push('color:' + p.color);
      if (p.bg) s.push('background-color:' + p.bg);
      return s.join(';');
    };
    const pt = v => Math.round(Number(v) / 20 * 10) / 10;
    const paraStyle = list => {
      const o = {};
      for (const p of list) {
        if (!p) continue;
        const jc = val(one(p, 'w:jc')); if (jc) o.align = jc === 'both' || jc === 'distribute' ? 'justify' : jc === 'end' ? 'right' : jc === 'start' ? 'left' : jc;
        const ind = one(p, 'w:ind');
        if (ind) {
          const l = at(ind, 'w:left') ?? at(ind, 'w:start'); if (l != null) o.left = pt(l);
          if (at(ind, 'w:firstLine') != null) o.first = pt(at(ind, 'w:firstLine')); if (at(ind, 'w:hanging') != null) o.first = -pt(at(ind, 'w:hanging'));
        }
        const sp = one(p, 'w:spacing');
        if (sp) {
          if (at(sp, 'w:before') != null) o.before = pt(at(sp, 'w:before')); if (at(sp, 'w:after') != null) o.after = pt(at(sp, 'w:after'));
          if (at(sp, 'w:line') != null && (at(sp, 'w:lineRule') || 'auto') === 'auto') o.line = Math.round(Number(at(sp, 'w:line')) / 240 * 100) / 100;
        }
      }
      return o;
    };
    const paraCss = (o, inList) => {
      const s = [];
      if (o.align && o.align !== 'left') s.push('text-align:' + o.align);
      if (!inList) {
        if (o.left > 0) s.push(`margin-left:${Math.min(o.left, 300)}pt`);
        if (o.first) s.push(`text-indent:${Math.max(-100, Math.min(o.first, 200))}pt`);
      }
      if (o.before >= 0) s.push(`margin-top:${Math.min(o.before, 48)}pt`);
      if (o.after >= 0) s.push(`margin-bottom:${Math.min(o.after, 48)}pt`);
      if (o.line > 0 && o.line <= 4) s.push('line-height:' + o.line);
      return s.join(';');
    };
    const esc_ = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // Nội dung của một run
    const runHtml = r => {
      let h = '';
      const walk = n => {
        for (const c of n.children) {
          const t = c.nodeName;
          if (t === 'w:t') h += esc_(c.textContent);
          else if (t === 'w:tab') h += '    ';
          else if (t === 'w:br') { if (at(c, 'w:type') !== 'page') h += '<br>'; } else if (t === 'w:cr') h += '<br>';
          else if (t === 'w:noBreakHyphen') h += '-';
          else if (t === 'w:drawing' || t === 'w:pict') { for (const b of c.getElementsByTagName('a:blip')) h += imageToken(at(b, 'r:embed')); for (const b of c.getElementsByTagName('v:imagedata')) h += imageToken(at(b, 'r:id')); }
          else if (t === 'mc:AlternateContent') { const ch = one(c, 'mc:Choice') || one(c, 'mc:Fallback'); if (ch) walk(ch); }
        }
      };
      walk(r);
      return h;
    };
    const wrapRun = (html, p, withSpan) => {
      let h = html;
      if (p.va === 'superscript') h = `<sup>${h}</sup>`; else if (p.va === 'subscript') h = `<sub>${h}</sub>`;
      if (p.s) h = `<s>${h}</s>`;
      if (p.u) h = `<u>${h}</u>`;
      if (p.i) h = `<em>${h}</em>`;
      if (p.b) h = `<strong>${h}</strong>`;
      const st = withSpan ? runStyle(p) : '';
      return st ? `<span style="${st}">${h}</span>` : h;
    };

    // Một đoạn văn: gom các run cùng kiểu, nếu cả đoạn cùng một kiểu chữ thì đưa lên thẻ đoạn
    const inlineParts = (p, pStyleId) => {
      const base = runProps([dd && one(one(dd, 'w:rPrDefault'), 'w:rPr'), ...chain(normal).map(s => s.rPr), ...chain(pStyleId).map(s => s.rPr)]);
      const parts = [];
      const add = (html, props) => { if (!html) return; const k = JSON.stringify(props), last = parts[parts.length - 1]; if (last && last.k === k) last.html += html; else parts.push({ html, props, k }); };
      const go = n => {
        for (const c of n.children) {
          const t = c.nodeName;
          if (t === 'w:r') {
            const rs = val(one(one(c, 'w:rPr'), 'w:rStyle'));
            add(runHtml(c), { ...base, ...runProps([...chain(rs).map(s => s.rPr), one(c, 'w:rPr')]) });
          } else if (/^(w:hyperlink|w:ins|w:smartTag|w:sdt|w:sdtContent|w:fldSimple|w:customXml)$/.test(t)) go(c);
          else if (t === 'm:oMath' || t === 'm:oMathPara') add(esc_([...c.getElementsByTagName('m:t')].map(x => x.textContent).join('')), base);
        }
      };
      go(p);
      return { parts, base };
    };
    const paraHtml = (p, extra) => {
      const pPr = one(p, 'w:pPr'), sid = val(one(pPr, 'w:pStyle')) || normal, ch = chain(sid);
      const { parts, base } = inlineParts(p, sid);
      const ps = paraStyle([dd && one(one(dd, 'w:pPrDefault'), 'w:pPr'), ...(styles[normal] && sid !== normal ? chain(normal).map(s => s.pPr) : []), ...ch.map(s => s.pPr), pPr]);
      const hm = /^Heading\s*(\d)$/i.exec(sid);
      const tag = extra?.li ? 'li' : hm?.[1] ? 'h' + Math.min(+hm[1], 4) : 'p';
      const styleOf = new Set(parts.map(x => runStyle(x.props)));
      const hoist = parts.length && styleOf.size === 1 ? [...styleOf][0] : '';
      const css = [paraCss(ps, !!extra?.li), hoist].filter(Boolean).join(';');
      const inner = parts.map(x => wrapRun(x.html, x.props, !hoist)).join('');
      return { tag, ps, css, inner, empty: !parts.length, sid };
    };

    // Bảng
    const tableHtml = t => {
      const rows = kids(t, 'w:tr'), grid = kids(one(t, 'w:tblGrid'), 'w:gridCol').map(g => Number(at(g, 'w:w')) || 0), total = grid.reduce((a, b) => a + b, 0);
      const open = {}, table = [];
      for (const tr of rows) {
        let col = 0; const cells = [];
        for (const tc of kids(tr, 'w:tc')) {
          const pr = one(tc, 'w:tcPr'), span = Number(val(one(pr, 'w:gridSpan')) || 1), vm = one(pr, 'w:vMerge');
          if (vm && (val(vm) || 'continue') !== 'restart') { if (open[col]) open[col].rowspan++; col += span; continue; }
          const w = grid.slice(col, col + span).reduce((a, b) => a + b, 0), cell = { span, rowspan: 1, w: total && w ? Math.round(w / total * 100) : 0, content: blocksHtml(tc), bg: color(at(one(pr, 'w:shd'), 'w:fill')), va: val(one(pr, 'w:vAlign')) };
          if (vm) open[col] = cell; else delete open[col];
          cells.push(cell); col += span;
        }
        table.push(cells);
      }
      return '<table>' + table.map((cells, ri) => '<tr>' + cells.map(c => {
        const st = [ri === 0 && c.w ? `width:${c.w}%` : '', c.bg ? 'background-color:' + c.bg : '', /^(center|bottom)$/.test(c.va || '') ? 'vertical-align:' + (c.va === 'center' ? 'middle' : 'bottom') : ''].filter(Boolean).join(';');
        return `<td${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.rowspan > 1 ? ` rowspan="${c.rowspan}"` : ''}${st ? ` style="${st}"` : ''}>${c.content}</td>`;
      }).join('') + '</tr>').join('') + '</table>';
    };

    // Dãy khối (đoạn, bảng, danh sách) trong thân văn bản hoặc một ô bảng
    const blocksHtml = (root, list) => {
      const nodes = list || [...root.children];
      let out = '', stack = [], emptyRun = 0; const counters = {};
      const closeTo = n => { while (stack.length > n) out += '</li></' + stack.pop().tag + '>'; };
      for (const n of nodes) {
        if (n.nodeName === 'w:tbl') { closeTo(0); out += tableHtml(n); emptyRun = 0; continue; }
        if (n.nodeName !== 'w:p') continue;
        const pPr = one(n, 'w:pPr'), sid = val(one(pPr, 'w:pStyle')) || normal;
        const np = one(pPr, 'w:numPr') || chain(sid).map(s => s.pPr && one(s.pPr, 'w:numPr')).filter(Boolean).pop();
        const id = val(one(np, 'w:numId')), lvl = Number(val(one(np, 'w:ilvl')) || 0);
        if (np && id && id !== '0') {
          emptyRun = 0;
          const h = paraHtml(n, { li: true }), fmt = fmtOf(id, lvl), tag = fmt === 'bullet' || fmt === 'none' ? 'ul' : 'ol';
          while (stack.length && (stack[stack.length - 1].lvl > lvl || (stack[stack.length - 1].lvl === lvl && (stack[stack.length - 1].tag !== tag || stack[stack.length - 1].id !== id)))) out += '</li></' + stack.pop().tag + '>';
          const key = id + '|' + lvl, absId = numAbs[id];
          counters[key] = (counters[key] ?? ((absStart[absId + '|' + lvl] || 1) - 1)) + 1;
          for (const k of Object.keys(counters)) if (k.startsWith(id + '|') && Number(k.split('|')[1]) > lvl) delete counters[k];
          if (stack.length && stack[stack.length - 1].lvl === lvl) out += '</li><li' + (h.css ? ` style="${h.css}"` : '') + '>';
          else {
            const ls = tag === 'ol' && LS[fmt] && LS[fmt] !== 'decimal' ? `list-style-type:${LS[fmt]}` : '';
            out += `<${tag}${tag === 'ol' && counters[key] > 1 ? ` start="${counters[key]}"` : ''}${ls ? ` style="${ls}"` : ''}><li${h.css ? ` style="${h.css}"` : ''}>`;
            stack.push({ tag, lvl, id });
          }
          out += h.inner;
          continue;
        }
        closeTo(0);
        const h = paraHtml(n);
        if (h.empty) { if (++emptyRun <= 2) out += '<p><br></p>'; continue; }
        emptyRun = 0;
        out += `<${h.tag}${h.css ? ` style="${h.css}"` : ''}>${h.inner}</${h.tag}>`;
      }
      closeTo(0);
      return out;
    };

    // Cắt phần kiến thức: trước dòng bắt đầu phần luyện tập
    const body = [...doc.getElementsByTagName('w:body')[0].children].filter(c => c.nodeName === 'w:p' || c.nodeName === 'w:tbl');
    const textOf = p => [...p.getElementsByTagName('w:t')].map(t => t.textContent).join('');
    let cut = body.findIndex(n => n.nodeName === 'w:p' && isStart[0](textOf(n)));
    if (cut < 0) cut = body.findIndex(n => n.nodeName === 'w:p' && isStart[1](textOf(n)));
    if (cut < 0) cut = body.length;
    const html = blocksHtml(null, body.slice(0, cut));
    await Promise.all([...pending.values()].map(v => v.job));
    const fixed = html.replace(/\[\[img:(\w+)\]\]/g, (m, k) => images[k] ? m : '[hình không đọc được]');
    if (fixed.length > 650000) return null;
    return fixed.replace(/<p><br><\/p>(<p><br><\/p>)+$/, '');
  } catch { return null; }
}
