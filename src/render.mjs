import {readFile} from 'node:fs/promises';
import {report} from './report.mjs';

export async function render(snapshot, digest = report(snapshot)) {
  const [layout,css,plan,app] = await Promise.all(
    ['../ui/layout.html','../ui/style.css','plan.js','../ui/app.js']
      .map(path => readFile(new URL(path, import.meta.url), 'utf8')));
  const json = JSON.stringify({...snapshot,digest}).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const parts = {css,plan,app,json};
  return layout.replace(/@@(css|plan|app|json)@@/g, (_,name) => parts[name]);
}
