/**
 * test/ical-builder.test.js
 * iCal 生成器的纯函数测试（node --test，无外部依赖）
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildICalendar, escapeICalText, foldICalLine, normalizeICalendar } = require('../src/core/ical-builder');

// 把折行后的物理行还原成逻辑行：续行以单个空格开头，去掉 CRLF + 空格即可
function unfold(ics) {
  return ics.replace(/\r\n /g, '');
}

function physicalLines(ics) {
  return ics.split('\r\n');
}

test('escapeICalText 转义 , ; \\ 和换行', () => {
  assert.equal(escapeICalText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  assert.equal(escapeICalText(''), '');
  assert.equal(escapeICalText(null), '');
});

test('foldICalLine：短行原样返回', () => {
  const line = 'SUMMARY:德国 vs 法国';
  assert.equal(foldICalLine(line), line);
});

test('foldICalLine：长行每物理行不超过 75 字节，且不拆散多字节字符', () => {
  const line = 'SUMMARY:' + '德国队迎战法国队，这是一场非常精彩的欧洲杯半决赛对决，值得熬夜观看。'.repeat(3);
  const folded = foldICalLine(line);
  for (const physical of folded.split('\r\n')) {
    assert.ok(Buffer.byteLength(physical, 'utf-8') <= 75, `超长行: ${physical}`);
  }
  // 续行以空格开头，展开后与原文一致
  const parts = folded.split('\r\n');
  assert.ok(parts.length > 1);
  assert.ok(parts.slice(1).every(p => p.startsWith(' ')));
  assert.equal(unfold(folded), line);
});

test('normalizeICalendar：超长行被折行，展开后内容不变', () => {
  const longLine = 'SUMMARY:' + '德国队迎战法国队，这是一场非常精彩的欧洲杯半决赛对决，值得熬夜观看。'.repeat(2);
  const input = ['BEGIN:VCALENDAR', longLine, 'END:VCALENDAR'].join('\r\n');
  const output = normalizeICalendar(input);
  for (const physical of physicalLines(output)) {
    assert.ok(Buffer.byteLength(physical, 'utf-8') <= 75, `超长行: ${physical}`);
  }
  assert.equal(unfold(output), unfold(input));
});

test('buildICalendar：同开球时间的两场比赛 UID 不撞', () => {
  const matches = [
    { startTime: '2028-06-09T19:00:00Z', homeTeam: '德国', awayTeam: '法国', stage: '小组赛' },
    { startTime: '2028-06-09T19:00:00Z', homeTeam: '西班牙', awayTeam: '意大利', stage: '小组赛' }
  ];
  const ics = buildICalendar({ calName: '测试', matches });
  const uids = physicalLines(unfold(ics)).filter(l => l.startsWith('UID:'));
  assert.equal(uids.length, 2);
  assert.notEqual(uids[0], uids[1]);
});

test('buildICalendar：没有球场时不写 LOCATION', () => {
  const ics = buildICalendar({
    calName: '测试',
    matches: [{ startTime: '2028-06-09T19:00:00Z', homeTeam: '德国', awayTeam: '法国', stage: '小组赛' }]
  });
  assert.ok(!unfold(ics).includes('LOCATION:'));
});

test('buildICalendar：淘汰赛 150 分钟、小组赛 120 分钟', () => {
  const ics = buildICalendar({
    calName: '测试',
    matches: [
      { startTime: '2028-06-09T19:00:00Z', homeTeam: '德国', awayTeam: '法国', stage: '小组赛' },
      { startTime: '2028-07-01T19:00:00Z', homeTeam: '德国', awayTeam: '法国', stage: '半决赛' }
    ]
  });
  const lines = physicalLines(unfold(ics));
  const ends = lines.filter(l => l.startsWith('DTEND:'));
  assert.equal(ends[0], 'DTEND:20280609T210000Z');
  assert.equal(ends[1], 'DTEND:20280701T213000Z');
});

test('buildICalendar：状态翻成中文，且每物理行不超过 75 字节', () => {
  const ics = buildICalendar({
    calName: '测试',
    matches: [{
      startTime: '2028-06-09T19:00:00Z',
      homeTeam: '🇩🇪 德国',
      awayTeam: '🇫🇷 法国',
      status: 'FINISHED',
      stage: '半决赛',
      score: { home: 2, away: 1 },
      venue: '安联球场',
      note: '常规时间 1:1，点球大战 4:3，这是一场打满了加时赛的经典对决'
    }]
  });
  const unfolded = unfold(ics);
  assert.ok(unfolded.includes('状态: 已结束'));
  assert.ok(unfolded.includes('SEQUENCE:0'));
  for (const physical of physicalLines(ics)) {
    assert.ok(Buffer.byteLength(physical, 'utf-8') <= 75, `超长行: ${physical}`);
  }
});
