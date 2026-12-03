const fs = require('fs');
let s = fs.readFileSync('main.js', 'utf8');
if (s.includes('lunetteEl')) { console.log('Déjà installé.'); process.exit(0); }
const a = 'function updateViewmodel(dt) {';
const b = 'for (const k in vms) vms[k].visible = show && k === id;';
if (!s.includes(a) || !s.includes(b)) { console.log('Code non trouvé, rien changé.'); process.exit(1); }
s = s.replace(a, `const lunetteEl = document.createElement('div');
lunetteEl.style.cssText = 'position:absolute;inset:0;display:none;pointer-events:none;background:' +
  'linear-gradient(#000,#000) center/100% 1px no-repeat,linear-gradient(#000,#000) center/1px 100% no-repeat,' +
  'radial-gradient(circle at center,transparent 0 36vmin,#000 36.5vmin)';
document.getElementById('hud').prepend(lunetteEl);

` + a);
s = s.replace(b, `const scoped = show && loadout.cur.def.att?.optic === 'scope' && aimK > 0.85;
  lunetteEl.style.display = scoped ? 'block' : 'none';
  document.getElementById('crosshair').style.display = scoped ? 'none' : '';
  for (const k in vms) vms[k].visible = show && !scoped && k === id;`);
fs.writeFileSync('main.js', s);
console.log('Lunette installée.');
