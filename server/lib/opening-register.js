'use strict';

const staffRoles = ['admin', 'moderator', 'staff'];
const stages = ['before', 'opening', 'after', 'control'];
const statuses = ['new', 'active', 'review', 'done', 'na'];
const required = ['required', 'recommended', 'check'];
const frequencies = ['once', 'regular', 'wear'];

function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function text(value, max, optional = false) {
  if (value == null && optional) return '';
  if (typeof value !== 'string' || value.includes('\0') || value.length > max || (!optional && !value.trim())) fail('Проверьте текст карточки');
  return value.trim();
}
function choice(value, options) {
  if (!options.includes(value)) fail('Проверьте этап, тип или статус карточки');
  return value;
}
function date(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail('Проверьте дату');
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) fail('Проверьте дату');
  return value;
}
function id(value) {
  if (!/^[1-9]\d{0,17}$/.test(String(value ?? ''))) fail('Проверьте сотрудника или номер карточки');
  return String(value);
}
function amount(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e9) fail('Проверьте количество или сумму');
  return value;
}
function link(value) {
  const url = text(value, 1000, true);
  if (!url) return '';
  try { if (new URL(url).protocol === 'https:') return url; } catch {}
  fail('Укажите ссылку HTTPS');
}
function input(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Проверьте карточку');
  const kind = choice(body.kind, ['task', 'document', 'purchase']);
  const d = body.details || {};
  const details = kind === 'document' ? {
    obligation: choice(d.obligation, required),
    onSite: d.onSite === true, maintained: d.maintained === true, renewable: d.renewable === true,
    presenceVerified: d.presenceVerified === true, reviewVerified: d.reviewVerified === true,
    legalBasis: text(d.legalBasis, 1500, true), legalLink: link(d.legalLink),
    storage: text(d.storage, 500, true), locationLink: link(d.locationLink),
    issuedOn: date(d.issuedOn), validUntil: date(d.validUntil), interval: text(d.interval, 100, true)
  } : kind === 'purchase' ? {
    unit: text(d.unit, 40, true), planned: amount(d.planned), available: amount(d.available),
    ordered: amount(d.ordered), received: amount(d.received), budget: amount(d.budget),
    price: amount(d.price), supplier: text(d.supplier, 200, true),
    frequency: choice(d.frequency, frequencies), interval: text(d.interval, 100, true),
    threshold: amount(d.threshold)
  } : {description: text(d.description, 3000, true)};
  return {
    residence: text(body.residence, 100), area: choice(body.area, ['hotel', 'cafe']),
    stage: choice(body.stage, stages), kind, title: text(body.title, 200), category: text(body.category, 100),
    owner: id(body.owner), assignee: body.assignee ? id(body.assignee) : null,
    status: choice(body.status, statuses), due: date(body.due), renew: date(body.renew), details
  };
}
function access(user, residence, owner, assignee) {
  if (!user?.is_active || !staffRoles.includes(user.role)) return null;
  if (user.role === 'admin') return 'edit';
  if (user.role === 'moderator' && ['all', residence].includes(user.place)) return 'edit';
  if ([owner, assignee].some(value => value != null && String(value) === String(user.id))) return 'read';
  return null;
}
function remaining(d) {
  if (d.planned == null || d.available == null || d.ordered == null || d.received == null) return null;
  // Available is current stock. Received is fulfilled order quantity, not extra stock.
  return Math.max(0, d.planned - d.available - Math.max(0, d.ordered - d.received));
}
module.exports = {input, access, remaining, id, fail};
