import { Platform, StatusBar as NativeStatusBar, StyleSheet } from 'react-native';
import { accent, iconMuted, ink, line, muted, paper, success, surface } from './theme';
import * as theme from './theme';

// 顶栏统一规格
const TOPBAR_HEIGHT = 46;
const TOPBAR_PADDING_H = 18;

export const profileStyles = StyleSheet.create({
  avatarFallback: { backgroundColor: theme.surfaceSoft, alignItems: 'center', justifyContent: 'center' },
  avatarPage: { paddingBottom: 8 },
  avatarHero: { alignItems: 'center', paddingVertical: 28, gap: 12 },
  avatarHeroHint: { color: theme.textSubtle, fontSize: 12.5 },
  profileHero: {
    backgroundColor: theme.surfaceSoft,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginTop: 3,
  },
  profileAvatarText: {
    color: ink,
    fontSize: 26,
    fontWeight: '700',
  },
  profileName: {
    color: ink,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 0,
  },
  profileHeroDetails: { flex: 1, marginLeft: 15 },
  profileId: { color: muted, fontSize: 11, marginTop: 7 },
  profileChevron: { color: theme.textDisabledLight, fontSize: 28, marginLeft: 8 },
  profileMenuRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', paddingLeft: 15, paddingRight: 15, borderBottomWidth: 1, borderBottomColor: theme.surfaceSoft },
  profileMenuRowLast: { borderBottomWidth: 0 },
  profileRowLast: { borderBottomWidth: 0 },
  profileMenuIcon: { width: 30, color: ink, fontSize: 18 },
  profileMenuLabel: { flex: 1, color: ink, fontSize: 14 },
  profileMenuValue: { color: muted, fontSize: 12 },
  profileChevronSmall: { color: theme.textDisabledLight, fontSize: 22, paddingLeft: 9 },
  profilePhone: {
    color: muted,
    fontSize: 13,
    marginTop: 5,
  },
  profileStats: {
    backgroundColor: 'white',
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingVertical: 16,
  },
  profileStat: {
    flex: 1,
    alignItems: 'center',
  },
  profileStatValue: {
    color: ink,
    fontSize: 19,
    fontWeight: '700',
  },
  profileStatLabel: {
    color: muted,
    fontSize: 11,
    marginTop: 4,
  },
  profileDivider: {
    width: 1,
    height: 30,
    backgroundColor: line,
  },
  profileSectionTitle: {
    color: ink,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 24,
    marginBottom: 9,
    marginLeft: 3,
  },
  profileCard: {
    borderWidth: 1,
    borderColor: line,
    backgroundColor: 'white',
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 4,
  },
  announcementCard: {
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  dangerZone: {
    minHeight: 72,
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.dangerBorder,
    backgroundColor: 'white',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  profileRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: theme.surfaceSoft,
  },
  profileLabel: {
    color: muted,
    fontSize: 13,
  },
  profileValue: {
    color: ink,
    fontSize: 13,
    fontWeight: '600',
  },
  profileInput: {
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 13,
    marginTop: 8,
    backgroundColor: theme.surfaceMuted,
    color: ink,
    fontSize: 14,
  },
  emailBindRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emailCodeInput: {
    flex: 1,
  },
  profileAction: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: theme.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 9,
  },
  profileActionDisabled: {
    opacity: 0.5,
  },
  profileActionText: {
    color: accent,
    fontWeight: '700',
    fontSize: 13,
  },
  profileHint: {
    color: theme.textDarkMuted,
    fontSize: 12,
    marginTop: 8,
  },
  profileCaption: {
    color: muted,
    fontSize: 12,
    lineHeight: 19,
    paddingVertical: 12,
  },
  realNameActions: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 10,
  },
  realNameRefresh: {
    backgroundColor: theme.surfaceAltSoft,
  },
  realNameWebView: { flex: 1, backgroundColor: 'white' },
  certifyHint: { color: muted, fontSize: 12, textAlign: 'center', paddingHorizontal: 18, paddingVertical: 10, backgroundColor: 'white' },
  logoutButton: {
    height: 50,
    backgroundColor: 'white',
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 30,
  },
  logoutText: {
    color: theme.inkDeep,
    fontWeight: '700',
    fontSize: 14,
  },
  profileSubpageHeader: { minHeight: TOPBAR_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingHorizontal: TOPBAR_PADDING_H },
  profileSubpageBack: { color: ink, fontSize: 30, lineHeight: 32, width: 24 },
  profileSubpageTitle: { color: ink, fontSize: 17, fontWeight: '700' },
  avatarRowValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  avatarSmallText: {
    color: ink,
    fontSize: 15,
    fontWeight: '700',
  },
  memberHero: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 20,
  },
  memberNote: {
    color: muted,
    fontSize: 13,
    lineHeight: 21,
    paddingVertical: 4,
  }
});
