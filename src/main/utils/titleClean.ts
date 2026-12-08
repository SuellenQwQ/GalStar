export function cleanTitleForSearch(raw: string): string {
  let cleaned = raw
    .replace(/【[^】]*】/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/（[^）]*）/g, ' ')
    .replace(/\bv(?:er)?\.?\s*\d+(?:\.\d+)*[a-z]?\b/gi, ' ')
    .replace(
      /(?:简体中文|繁体中文|官方中文|中文版|汉化版|汉化|中文|简中|繁中|硬盘版|免安装版|免安装|绿色版|完整版|破解版|整合版|典藏版|全CG|无修|步兵|CHS|CHT)/gi,
      ' '
    )
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!cleaned) {
    cleaned = raw.trim()
  }
  return cleaned
}
