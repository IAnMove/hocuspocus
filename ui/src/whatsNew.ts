/**
 * Newest first. One short line per notable user-facing change since 5 October 2026.
 * WHATS_NEW_CHANGELOG_MARK is the title of the newest CHANGELOG paragraph these
 * lines cover. The test fails when too many paragraphs pile up above it: add the
 * notable ones here and move the mark.
 */
export const WHATS_NEW_CHANGELOG_MARK = 'A 3D bust and a 3D body per character.'

export const WHATS_NEW = [
  { pr: 1276, key: 'welcome.lines.pr1276' },
  { pr: 1275, key: 'welcome.lines.pr1275' },
  { pr: 1274, key: 'welcome.lines.pr1274' },
  { pr: 1272, key: 'welcome.lines.pr1272' },
  { pr: 1271, key: 'welcome.lines.pr1271' },
  { pr: 1268, key: 'welcome.lines.pr1268' },
  { pr: 1267, key: 'welcome.lines.pr1267' },
  { pr: 1264, key: 'welcome.lines.pr1264' },
  { pr: 1263, key: 'welcome.lines.pr1263' },
  { pr: 1262, key: 'welcome.lines.pr1262' },
  { pr: 1255, key: 'welcome.lines.pr1255' },
  { pr: 1253, key: 'welcome.lines.pr1253' },
  { pr: 1250, key: 'welcome.lines.pr1250' },
  { pr: 1249, key: 'welcome.lines.pr1249' },
  { pr: 1237, key: 'welcome.lines.pr1237' },
  { pr: 1235, key: 'welcome.lines.pr1235' },
  { pr: 1204, key: 'welcome.lines.pr1204' },
  { pr: 1201, key: 'welcome.lines.pr1201' },
  { pr: 1178, key: 'welcome.lines.pr1178' },
  { pr: 1172, key: 'welcome.lines.pr1172' },
  { pr: 1170, key: 'welcome.lines.pr1170' },
  { pr: 1169, key: 'welcome.lines.pr1169' },
  { pr: 1168, key: 'welcome.lines.pr1168' },
  { pr: 1167, key: 'welcome.lines.pr1167' },
  { pr: 1163, key: 'welcome.lines.pr1163' },
  { pr: 1157, key: 'welcome.lines.pr1157' },
  { pr: 1152, key: 'welcome.lines.pr1152' },
  { pr: 961, key: 'welcome.lines.pr961' },
] as const

export const WELCOME_SEEN_KEY = 'hocuspocus_welcome_seen_v2'

export function latestWhatsNewPr(): number {
  return WHATS_NEW[0]?.pr ?? 0
}
