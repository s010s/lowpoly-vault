import editions from './museum-editions.json' with { type: 'json' };
import { normalizeSiteBase } from './routes.js';

export function museumEditionHref(id, lang, base) {
  if (!Object.hasOwn(editions, id)) return '';
  const prefix = lang === 'zh' || lang === 'zh-CN' ? 'zh-CN/' : '';
  return normalizeSiteBase(base) + prefix + 'museum-editions/' + encodeURIComponent(id) + '/';
}
