/**
 * src/core/ical-builder.js
 * 通用的 iCalendar (.ics) 生成引擎
 */

const { formatDateToICal, getEndTime } = require('./time-utils');

/**
 * 对 iCal 中的特殊字符进行标准转义
 */
function escapeICalText(text) {
  if (!text) return '';
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * RFC 5545 折行：单行不得超过 75 个字节（octet），超出的部分以 CRLF + 单个空格续行。
 * 按 UTF-8 字节切分，不拆散多字节字符（中文、Emoji 各占 3-4 字节）。
 * @param {string} line 折行前的完整逻辑行
 * @returns {string} 折行后的行（内部用 \r\n + 空格连接）
 */
function foldICalLine(line) {
  const bytes = Buffer.from(line, 'utf-8');
  if (bytes.length <= 75) return line;

  const chunks = [];
  let start = 0;
  let first = true;
  while (start < bytes.length) {
    // 首行 75 字节，续行要留 1 字节给行首空格，所以只取 74 字节内容
    const limit = first ? 75 : 74;
    let end = Math.min(start + limit, bytes.length);
    // 回退到上一个 UTF-8 字符边界，避免把多字节字符从中间切开
    while (end > start && (bytes[end] & 0xc0) === 0x80) end--;
    // 极端情况：单个字符本身超过限长（实际不存在），直接按限长切
    if (end === start) end = Math.min(start + limit, bytes.length);
    chunks.push(bytes.subarray(start, end).toString('utf-8'));
    start = end;
    first = false;
  }
  return chunks.join('\r\n ');
}

// football-data.org 比赛状态英文到中文的映射（DESCRIPTION 里展示用）
const STATUS_MAP = {
  SCHEDULED: '未开始',
  TIMED: '已定档',
  IN_PLAY: '进行中',
  PAUSED: '中场休息',
  FINISHED: '已结束',
  SUSPENDED: '中断',
  POSTPONED: '延期',
  CANCELLED: '取消',
  AWARDED: '判罚'
};

// 淘汰赛阶段默认按 150 分钟算（含加时与点球），小组赛默认 120 分钟
const KNOCKOUT_STAGE_PATTERN = /决赛|半决赛|1\/4|1\/8|32强/;

/**
 * 构建 .ics 文本内容
 * @param {object} params
 * @param {string} params.calName 日历名称（如：2028 欧洲杯⚽🇪🇺）
 * @param {Array<object>} params.matches 标准化的比赛对象列表
 * @returns {string} 符合 RFC 5545 规范的 .ics 完整字符串
 */
function buildICalendar({ calName, matches = [] }) {
  const nowICal = formatDateToICal(new Date());

  // 日历头部元数据
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CalendarHub//NONSGML Event Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeICalText(calName)}`,
    'X-WR-TIMEZONE:UTC',
    'REFRESH-INTERVAL;VALUE=DURATION:PT30M',
    'X-PUBLISHED-TTL:PT30M'
  ];

  // 遍历并生成每一个 VEVENT 事件块
  for (const [index, match] of matches.entries()) {
    const startICal = formatDateToICal(match.startTime);
    const isKnockout = KNOCKOUT_STAGE_PATTERN.test(match.stage || '');
    const endICal = formatDateToICal(
      match.endTime || getEndTime(match.startTime, isKnockout ? 150 : 120)
    );

    // 1. 动态生成 Summary（标题）
    // 比分优先显示（支持已结束或进行中的比赛）
    let summary = `${match.homeTeam} vs ${match.awayTeam}`;
    if (match.score && (match.status === 'FINISHED' || match.status === 'IN_PLAY')) {
      summary = `${match.homeTeam} ${match.score.home}:${match.score.away} ${match.awayTeam}`;
    }

    // 2. 动态生成 Description（描述详情）
    const descParts = [];
    if (match.stage) descParts.push(`阶段: ${match.stage}`);
    if (match.status) descParts.push(`状态: ${STATUS_MAP[match.status] || match.status}`);
    if (match.venue) descParts.push(`球场: ${match.venue}`);
    if (match.note) descParts.push(`备注: ${match.note}`);
    const description = descParts.join('\n');

    // 3. 构建单个 VEVENT
    // UID 兜底带上序号：小组赛末轮同组比赛同时开球，仅用开球时间会撞 UID
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${match.id || `match-${startICal}-${index}`}@calendarhub`);
    lines.push(`DTSTAMP:${nowICal}`);
    lines.push(`DTSTART:${startICal}`);
    lines.push(`DTEND:${endICal}`);
    lines.push(`SUMMARY:${escapeICalText(summary)}`);
    if (description) {
      lines.push(`DESCRIPTION:${escapeICalText(description)}`);
    }
    if (match.venue) {
      lines.push(`LOCATION:${escapeICalText(match.venue)}`);
    }
    lines.push('STATUS:CONFIRMED');
    lines.push('SEQUENCE:0');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');

  // iCalendar 规范要求换行符必须是 CRLF (\r\n)，且单行不超过 75 字节
  return lines.map(foldICalLine).join('\r\n');
}

/**
 * 规范化一份已有的 .ics 文本：先展开已有的折行，再按 75 字节重新折行。
 * 归档文件是旧版构建器生成的，里面有超长行；直接复制发布会把不合规的行带出去。
 * 折行/展开是无损的，逻辑行内容不变。
 * @param {string} text 原始 .ics 文本
 * @returns {string} 规范化后的 .ics 文本（CRLF 换行）
 */
function normalizeICalendar(text) {
  const logicalLines = String(text)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .reduce((acc, line) => {
      if (line.startsWith(' ') && acc.length > 0) {
        acc[acc.length - 1] += line.slice(1);
      } else if (line.length > 0) {
        acc.push(line);
      }
      return acc;
    }, []);
  return logicalLines.map(foldICalLine).join('\r\n');
}

module.exports = {
  buildICalendar,
  escapeICalText,
  foldICalLine,
  normalizeICalendar
};
