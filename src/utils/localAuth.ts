import {
  AppNotification,
  ApprovalRequest,
  CatechesisClass,
  FrontpageContent,
  LocalAuthUser,
  ParishSettings,
  Participant,
  ParticipantAttachment,
  PublicProgram,
  StudyMaterial,
  SystemUser,
} from '../types/catevia';
import {
  INITIAL_APPROVALS,
  INITIAL_CLASSES,
  INITIAL_MATERIALS,
  INITIAL_NOTIFICATIONS,
  INITIAL_PARTICIPANTS,
  INITIAL_SETTINGS,
} from '../data/seedData';
import { DEFAULT_FRONTPAGE_CONTENT, DEFAULT_PUBLIC_PROGRAMS } from '../data/cmsDefaults';

export const AUTH_USERNAME_DOMAIN = 'catevia.paroki';
export const DEFAULT_LOCAL_PASSWORD = '12345678';
export const DEFAULT_ADMIN_PASSWORD = 'admin123';

const LOCAL_ACCOUNTS_KEY = 'catevia_local_accounts_v1';
const LOCAL_SESSION_KEY = 'catevia_local_session_v1';
const LOCAL_DOMAIN_STORE_KEY = 'catevia_local_domain_store_v1';

export interface LocalUserAccount extends SystemUser {
  uid: string;
  username: string;
  password: string;
}

export interface LocalDomainStore {
  participants: Participant[];
  attachmentsByParticipant: Record<string, ParticipantAttachment[]>;
  classes: CatechesisClass[];
  approvals: ApprovalRequest[];
  materials: StudyMaterial[];
  materialProgressByUser: Record<string, Record<string, boolean>>;
  notifications: AppNotification[];
  settings: ParishSettings;
  frontpageContent: FrontpageContent;
  publicPrograms: PublicProgram[];
}

export const INITIAL_LOCAL_ACCOUNTS: LocalUserAccount[] = [
  {
    id: 'usr-01',
    uid: 'usr-01',
    username: 'admin',
    name: 'Andreas Hartono',
    email: 'admin@parokiyoseph.or.id',
    password: DEFAULT_ADMIN_PASSWORD,
    role: 'admin',
    lingkungan: 'Sekretariat Paroki',
    active: true,
    lastActive: 'Hari ini, 16:40',
  },
  {
    id: 'usr-02',
    uid: 'usr-02',
    username: 'pastor',
    name: 'RD. Yohanes Setiawan',
    email: 'pastor.yohanes@parokiyoseph.or.id',
    password: DEFAULT_LOCAL_PASSWORD,
    role: 'approver',
    lingkungan: 'Pastoran Paroki',
    active: true,
    lastActive: 'Hari ini, 15:12',
  },
  {
    id: 'usr-03',
    uid: 'usr-03',
    username: 'katekis',
    name: 'Maria Wulandari',
    email: 'maria.wulandari@parokiyoseph.or.id',
    password: DEFAULT_LOCAL_PASSWORD,
    role: 'operational',
    lingkungan: 'St. Lukas',
    active: true,
    lastActive: 'Hari ini, 14:50',
  },
  {
    id: 'usr-04',
    uid: 'usr-04',
    username: 'bambang',
    name: 'Bambang Suryadi',
    email: 'bambang.s@parokiyoseph.or.id',
    password: DEFAULT_LOCAL_PASSWORD,
    role: 'operational',
    lingkungan: 'St. Petrus Rasul',
    active: true,
    lastActive: 'Kemarin, 20:15',
  },
  {
    id: 'usr-05',
    uid: 'usr-05',
    username: 'agnes',
    name: 'Agnes Lestari',
    email: 'agnes.lestari@parokiyoseph.or.id',
    password: DEFAULT_LOCAL_PASSWORD,
    role: 'operational',
    lingkungan: 'St. Markus',
    active: true,
    lastActive: '18 Nov 2026, 11:05',
  },
  {
    id: 'usr-06',
    uid: 'usr-06',
    username: 'peserta',
    name: 'Clara Novita Sari',
    email: 'clara.novita@email.com',
    password: DEFAULT_LOCAL_PASSWORD,
    role: 'general',
    lingkungan: 'St. Lukas',
    active: true,
    lastActive: 'Hari ini, 13:20',
  },
];

export function normalizeUsername(identifier: string): string {
  const cleaned = identifier.trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned.includes('@')) {
    return cleaned.split('@')[0].replace(/\s+/g, '');
  }
  return cleaned.replace(/\s+/g, '');
}

export function resolveLoginEmail(identifier: string): string {
  const cleaned = identifier.trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned.includes('@')) {
    return cleaned;
  }
  const sanitized = cleaned.replace(/\s+/g, '');
  return `${sanitized}@${AUTH_USERNAME_DOMAIN}`;
}

export function isValidLoginIdentifier(identifier: string): boolean {
  const cleaned = identifier.trim().toLowerCase();
  if (!cleaned) return false;
  if (cleaned.includes('@')) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned);
  }
  return /^[a-z0-9._-]{3,40}$/.test(cleaned);
}

export function formatLoginIdentifier(email: string, username?: string): string {
  if (username && username.trim()) {
    return username.trim().toLowerCase();
  }
  const cleaned = email.trim().toLowerCase();
  const suffix = `@${AUTH_USERNAME_DOMAIN}`;
  if (cleaned.endsWith(suffix)) {
    return cleaned.slice(0, -suffix.length);
  }
  return email;
}

export function toSystemUser(account: LocalUserAccount): SystemUser {
  return {
    id: account.id,
    uid: account.uid,
    username: account.username,
    name: account.name,
    email: account.email,
    role: account.role,
    lingkungan: account.lingkungan,
    active: account.active,
    lastActive: account.lastActive,
  };
}

export function toLocalAuthUser(account: LocalUserAccount): LocalAuthUser {
  return {
    uid: account.uid,
    username: account.username,
    email: account.email,
    displayName: account.name,
    role: account.role,
  };
}

export function loadLocalAccounts(): LocalUserAccount[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(INITIAL_LOCAL_ACCOUNTS));
      return [...INITIAL_LOCAL_ACCOUNTS];
    }
    const parsed = JSON.parse(raw) as LocalUserAccount[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(INITIAL_LOCAL_ACCOUNTS));
      return [...INITIAL_LOCAL_ACCOUNTS];
    }
    return parsed.map((acc) => ({
      ...acc,
      uid: acc.uid || acc.id,
      username: acc.username || normalizeUsername(acc.email),
    }));
  } catch {
    return [...INITIAL_LOCAL_ACCOUNTS];
  }
}

export function saveLocalAccounts(accounts: LocalUserAccount[]): void {
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function findLocalAccountByIdentifier(
  accounts: LocalUserAccount[],
  identifier: string
): LocalUserAccount | undefined {
  const cleaned = identifier.trim().toLowerCase();
  if (!cleaned) return undefined;
  const resolvedEmail = resolveLoginEmail(cleaned);
  return accounts.find((acc) => {
    const accUsername = acc.username.trim().toLowerCase();
    const accEmail = acc.email.trim().toLowerCase();
    return (
      accUsername === cleaned ||
      accEmail === cleaned ||
      `${accUsername}@${AUTH_USERNAME_DOMAIN}` === resolvedEmail
    );
  });
}

export function loadLocalSessionUid(): string | null {
  try {
    return localStorage.getItem(LOCAL_SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveLocalSessionUid(uid: string): void {
  try {
    localStorage.setItem(LOCAL_SESSION_KEY, uid);
  } catch {
    // Ignore storage errors
  }
}

export function clearLocalSessionUid(): void {
  try {
    localStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function createInitialDomainStore(): LocalDomainStore {
  const seededParticipants: Participant[] = INITIAL_PARTICIPANTS.map((p) =>
    p.id === 'p-01' ? { ...p, ownerUid: 'usr-06' } : { ...p }
  );

  const initialProgressForPeserta: Record<string, boolean> = {};
  INITIAL_MATERIALS.forEach((m) => {
    if (m.completedByCurrentUser) {
      initialProgressForPeserta[m.id] = true;
    }
  });

  return {
    participants: seededParticipants,
    attachmentsByParticipant: {},
    classes: INITIAL_CLASSES.map((c) => ({
      ...c,
      sessions: c.sessions.map((s) => ({
        ...s,
        presentParticipantIds: [...s.presentParticipantIds],
      })),
    })),
    approvals: INITIAL_APPROVALS.map((a) => ({
      ...a,
      history: [...a.history],
    })),
    materials: INITIAL_MATERIALS.map((m) => ({
      ...m,
      keyPoints: [...m.keyPoints],
    })),
    materialProgressByUser: {
      'usr-06': initialProgressForPeserta,
    },
    notifications: INITIAL_NOTIFICATIONS.map((n) => ({
      ...n,
      roles: [...n.roles],
    })),
    settings: { ...INITIAL_SETTINGS },
    frontpageContent: {
      ...DEFAULT_FRONTPAGE_CONTENT,
      roleHighlights: [...DEFAULT_FRONTPAGE_CONTENT.roleHighlights],
      aboutHighlights: [...DEFAULT_FRONTPAGE_CONTENT.aboutHighlights],
      guideSteps: [...DEFAULT_FRONTPAGE_CONTENT.guideSteps],
      faqs: [...DEFAULT_FRONTPAGE_CONTENT.faqs],
    },
    publicPrograms: DEFAULT_PUBLIC_PROGRAMS.map((p) => ({
      ...p,
      learnItems: [...p.learnItems],
      requirements: [...p.requirements],
      documents: [...p.documents],
    })),
  };
}

export function loadLocalDomainStore(): LocalDomainStore {
  try {
    const raw = localStorage.getItem(LOCAL_DOMAIN_STORE_KEY);
    if (!raw) {
      const initial = createInitialDomainStore();
      localStorage.setItem(LOCAL_DOMAIN_STORE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<LocalDomainStore>;
    const fallback = createInitialDomainStore();
    return {
      participants: Array.isArray(parsed.participants) ? parsed.participants : fallback.participants,
      attachmentsByParticipant:
        parsed.attachmentsByParticipant && typeof parsed.attachmentsByParticipant === 'object'
          ? parsed.attachmentsByParticipant
          : fallback.attachmentsByParticipant,
      classes: Array.isArray(parsed.classes) ? parsed.classes : fallback.classes,
      approvals: Array.isArray(parsed.approvals) ? parsed.approvals : fallback.approvals,
      materials: Array.isArray(parsed.materials) ? parsed.materials : fallback.materials,
      materialProgressByUser:
        parsed.materialProgressByUser && typeof parsed.materialProgressByUser === 'object'
          ? parsed.materialProgressByUser
          : fallback.materialProgressByUser,
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : fallback.notifications,
      settings: parsed.settings ? { ...fallback.settings, ...parsed.settings } : fallback.settings,
      frontpageContent: parsed.frontpageContent
        ? { ...fallback.frontpageContent, ...parsed.frontpageContent }
        : fallback.frontpageContent,
      publicPrograms: Array.isArray(parsed.publicPrograms)
        ? parsed.publicPrograms
        : fallback.publicPrograms,
    };
  } catch {
    return createInitialDomainStore();
  }
}

export function saveLocalDomainStore(store: LocalDomainStore): void {
  try {
    localStorage.setItem(LOCAL_DOMAIN_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}
