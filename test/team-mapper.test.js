/**
 * test/team-mapper.test.js
 * 球队名称汉化映射测试（node --test，无外部依赖）
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { getTranslatedTeamName } = require('../src/competitions/euro/team-mapper');

test('字典精准匹配', () => {
  assert.equal(getTranslatedTeamName('Germany'), '🇩🇪 德国');
  assert.equal(getTranslatedTeamName('England'), '🏴󠁧󠁢󠁥󠁮󠁧󠁿 英格兰');
});

test('空名返回待定', () => {
  assert.equal(getTranslatedTeamName(''), '待定');
  assert.equal(getTranslatedTeamName(null), '待定');
  assert.equal(getTranslatedTeamName(undefined), '待定');
});

test('小组赛占位符：Winner/Runner-up Group', () => {
  assert.equal(getTranslatedTeamName('Winner Group A'), '⏳ A组第一');
  assert.equal(getTranslatedTeamName('Runner-up Group B'), '⏳ B组第二');
  assert.equal(getTranslatedTeamName('3rd Group C'), '⏳ 最佳小组第三');
});

test('淘汰赛占位符：Winner Match', () => {
  assert.equal(getTranslatedTeamName('Winner Match 1'), '⏳ 胜者');
});

test('未知球队兜底保留英文名', () => {
  assert.equal(getTranslatedTeamName('Atlantis'), '🇪🇺 Atlantis');
});

test('2028 欧洲杯预选赛 54 队全覆盖，不掉进兜底', () => {
  const allTeams = [
    'Germany', 'France', 'Spain', 'England', 'Portugal', 'Netherlands',
    'Italy', 'Belgium', 'Croatia', 'Denmark', 'Switzerland', 'Austria',
    'Scotland', 'Wales', 'Northern Ireland', 'Republic of Ireland',
    'Serbia', 'Poland', 'Ukraine', 'Sweden', 'Turkey', 'Hungary',
    'Czech Republic', 'Slovakia', 'Romania', 'Slovenia', 'Albania',
    'Georgia', 'Norway', 'Greece', 'Finland', 'Iceland',
    'Bosnia and Herzegovina', 'Israel', 'Montenegro', 'North Macedonia',
    'Faroe Islands', 'Estonia', 'Latvia', 'Malta', 'Andorra',
    'Gibraltar', 'Liechtenstein', 'Kazakhstan', 'Moldova', 'Belarus',
    'Cyprus', 'Azerbaijan', 'Lithuania', 'Luxembourg', 'San Marino',
    'Kosovo', 'Armenia', 'Bulgaria'
  ];
  assert.equal(allTeams.length, 54);
  for (const team of allTeams) {
    const translated = getTranslatedTeamName(team);
    assert.ok(!translated.startsWith('🇪🇺'), `${team} 未覆盖：${translated}`);
  }
});
