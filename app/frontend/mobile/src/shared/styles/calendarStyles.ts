import { Platform, StatusBar as NativeStatusBar, StyleSheet } from 'react-native';
import { accent, iconMuted, ink, line, muted, paper, success, surface } from './theme';
import * as theme from './theme';

// 顶栏统一规格
const TOPBAR_HEIGHT = 46;
const TOPBAR_PADDING_H = 18;

export const calendarStyles = StyleSheet.create({
  statsBackButton: { width: 44, height: 44, justifyContent: 'center' },
  listHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  listTitle: { color: ink, fontSize: 16, fontWeight: '700' },
  listCount: { color: muted, paddingHorizontal: 2, paddingVertical: 2, fontSize: 11, fontWeight: '700' },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  statsBack: {
    color: accent,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 8,
  },
  statsEntry: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 4,
  },
  statsEntryIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: theme.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsEntryIconText: {
    color: accent,
    fontSize: 20,
    fontWeight: '700',
  },
  statsEntryBody: {
    flex: 1,
    marginLeft: 11,
  },
  statsEntryTitle: {
    color: ink,
    fontWeight: '700',
    fontSize: 14,
  },
  statsEntryHint: {
    color: muted,
    fontSize: 11,
    marginTop: 4,
  },
  statsEntryArrow: {
    color: muted,
    fontSize: 24,
    paddingHorizontal: 5,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 7,
    marginBottom: 16,
  },
  arrow: {
    height: 36,
    width: 36,
    borderRadius: 18,
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    fontSize: 26,
    color: accent,
    marginTop: -3,
  },
  monthTitle: {
    fontWeight: '700',
    color: ink,
    fontSize: 17,
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  weekday: {
    width: '14.285%',
    textAlign: 'center',
    color: muted,
    fontSize: 11,
    paddingVertical: 8,
  },
  calendarGrid: {
    borderWidth: 1,
    borderColor: line,
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: 'white',
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 3,
  },
  dayCell: {
    width: '14.285%',
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumber: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  dayNumberActive: {
    backgroundColor: accent,
    borderRadius: 15,
  },
  dayText: {
    color: ink,
    fontSize: 13,
  },
  dayTextMuted: {
    color: theme.borderFaint,
  },
  dayTextActive: {
    color: 'white',
    fontWeight: '700',
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.textDarkMuted,
    position: 'absolute',
    bottom: 2,
  },
  dotActive: {
    backgroundColor: surface,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 13,
  },
  sourceTriggerRow: {
    minHeight: 30,
    justifyContent: 'center',
    alignItems: 'flex-end',
    marginBottom: 2,
  },
  sectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  todayButton: {
    backgroundColor: surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  todayButtonText: {
    color: ink,
    fontWeight: '700',
    fontSize: 12,
  },
  sectionTitle: {
    fontSize: 20,
    color: ink,
    fontWeight: '700',
  },
  sectionSub: {
    color: muted,
    fontSize: 12,
    marginTop: 4,
  },
  addButton: {
    backgroundColor: accent,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  addButtonText: {
    color: 'white',
    fontWeight: '700',
    fontSize: 12,
  },
  calendarContent: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    flexGrow: 1,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  calendarEmpty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 24,
  },
  emptyIcon: {
    fontSize: 23,
    color: theme.textLabelMuted,
  },
  emptyTitle: {
    marginTop: 8,
    color: ink,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 1,
    textAlign: 'center',
  },
  emptySub: {
    marginTop: 12,
    color: muted,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
  },
  eventCard: {
    backgroundColor: surface,
    borderRadius: 14,
    marginBottom: 8,
    paddingTop: 10,
    paddingBottom: 9,
    paddingLeft: 9,
    paddingRight: 11,
    flexDirection: 'row',
    alignItems: 'stretch',
    shadowColor: theme.shadowBlack,
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  eventRail: {
    width: 3,
    alignSelf: 'stretch',
    borderRadius: 2,
    backgroundColor: accent,
    marginRight: 9,
  },
  eventBody: {
    flex: 1,
  },
  eventTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eventTime: {
    color: theme.textDarkMuted,
    fontSize: 11,
    fontWeight: '800',
  },
  eventSource: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '800',
  },
  eventTag: {
    color: theme.textTertiarySoft,
    backgroundColor: theme.surfaceAltSoft,
    fontSize: 10,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  eventTitle: {
    color: ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    marginTop: 4,
  },
  eventPlace: {
    color: muted,
    fontSize: 11.5,
    marginTop: 4,
  },
  more: {
    color: muted,
    fontSize: 20,
    paddingLeft: 8,
  },
  searchSectionHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 10,
  },
  searchSectionTitle: {
    color: ink,
    fontSize: 15,
    fontWeight: '700',
  },
  searchCount: {
    color: muted,
    fontSize: 12,
  },
  searchMeta: {
    color: muted,
    fontSize: 11,
  },
  searchTodoStatus: {
    color: muted,
    fontSize: 11,
  }
});
