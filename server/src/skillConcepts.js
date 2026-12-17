export const groups = [
  ['làm vườn', 'chăm sóc cây xanh', 'chăm sóc cây cảnh', 'gardening'],
  ['tưới cây', 'tưới nước cho cây', 'watering plants'],
  ['cắt tỉa cây', 'tỉa cành'],
  ['bón phân'],
  ['pha chế', 'barista', 'pha cà phê'],
  ['bán hàng', 'sales'],
  ['tư vấn khách hàng', 'customer service'],
  ['reactjs', 'react.js', 'react'],
  ['frontend', 'front end', 'phát triển giao diện web', 'lập trình giao diện web'],
  ['javascript', 'js'],
  ['vue', 'vuejs', 'vue.js'],
  ['java'],
  ['phục vụ', 'waiter'],
  ['thu ngân', 'cashier'],
  ['giao hàng', 'shipper'],
  ['html', 'html5'],
  ['css', 'css3'],
  ['sql'],
  ['kỹ sư nông nghiệp'],
  ['phụ bếp', 'kitchen assistant'],
  ['kế toán', 'accounting', 'accountant', 'hạch toán', 'lập báo cáo tài chính'],
  ['kiểm toán', 'auditing', 'auditor'],
  ['điều dưỡng', 'chăm sóc người bệnh', 'nursing', 'nurse'],
  [
    'giáo viên tiếng anh',
    'dạy tiếng anh',
    'giảng dạy tiếng anh',
    'english teacher',
    'english teaching',
  ],
  ['thiết kế đồ họa', 'graphic design', 'graphic designer'],
  ['marketing', 'tiếp thị', 'digital marketing'],
  ['vận hành kho', 'quản lý kho', 'thủ kho', 'kiểm kê hàng hóa', 'warehouse management'],
  ['logistics', 'điều phối vận tải', 'điều phối giao nhận'],
  ['hành chính nhân sự', 'quản trị nhân lực', 'human resources'],
  ['điện công nghiệp', 'bảo trì điện', 'industrial electrician'],
  ['cơ khí', 'mechanical engineering', 'mechanical engineer'],
  ['lễ tân', 'receptionist', 'front desk'],
  ['đầu bếp', 'chef'],
  ['phân tích dữ liệu', 'data analysis', 'data analyst'],
  ['phiên dịch tiếng nhật', 'japanese interpreter', 'thông dịch tiếng nhật'],
  ['thiết kế nội thất', 'interior design', 'interior designer'],
];
export const clean = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
export const contains = (text, term) => (' ' + text + ' ').includes(' ' + term + ' ');
const concepts = groups.map((g) => g.map(clean));
export function identify(text) {
  return concepts.flatMap((terms, i) => (terms.some((t) => contains(text, t)) ? [i] : []));
}

// Direction matters. Knowing HTML is relevant to a frontend role, but a
// frontend title alone is not proof of every individual framework or skill.
const relations = {
  'làm vườn': { 'tưới cây': 0.92, 'cắt tỉa cây': 0.92, 'bón phân': 0.92 },
  'tưới cây': { 'làm vườn': 0.48 },
  'cắt tỉa cây': { 'làm vườn': 0.48 },
  'bón phân': { 'làm vườn': 0.48 },
  'bán hàng': { 'tư vấn khách hàng': 0.7 },
  'tư vấn khách hàng': { 'bán hàng': 0.7 },
  reactjs: { frontend: 0.8 },
  javascript: { frontend: 0.8 },
  vue: { frontend: 0.8 },
  html: { frontend: 0.8 },
  css: { frontend: 0.8 },
};

export function relationWeight(from, to) {
  return from === to ? 1 : (relations[groups[from][0]]?.[groups[to][0]] ?? 0);
}

// Only expand a complete known phrase. Extra qualifiers in a search such
// as "Senior Frontend" must not silently disappear.
export function searchConcept(query, target = 'jobs') {
  if (!/^[\p{L}\p{M}\d .+#-]+$/u.test(query)) return null;
  const term = clean(query);
  const id = concepts.findIndex((aliases) => aliases.includes(term));
  if (id < 0) return null;
  return {
    aliases: concepts[id],
    related: concepts.flatMap((aliases, other) => {
      // In both directions the evidence is a candidate skill and the
      // requirement is a job role. Only the side being searched changes.
      const weight = target === 'talents' ? relationWeight(other, id) : relationWeight(id, other);
      return id !== other && weight > 0 ? [{ aliases, label: groups[other][0] }] : [];
    }),
  };
}

// Only normalized dictionary entries reach this regex. Match "front-end"
// and "front end", while keeping "java" separate from "javascript".
export function skillPattern(aliases) {
  const terms = aliases.map((term) =>
    term.replaceAll('+', '\\+').replaceAll(' ', '[[:space:].-]+'),
  );
  return '(^|[^a-z0-9+#])(' + terms.join('|') + ')([^a-z0-9+#]|$)';
}
