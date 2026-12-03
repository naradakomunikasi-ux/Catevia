import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppNotification,
  ApprovalRequest,
  ApprovalStatus,
  CatechesisClass,
  FrontpageContent,
  FrontpageRegistrationPayload,
  FrontpageRegistrationResult,
  LocalAuthUser,
  PageId,
  ParishSettings,
  Participant,
  ParticipantAttachment,
  ParticipantDraft,
  ParticipantStatus,
  PendingUploadFile,
  ProgramType,
  PublicProgram,
  SiteMode,
  StudyMaterial,
  SystemUser,
  ToastMessage,
  UserRole,
} from '../types/catevia';
import {
  isFrontpageOutOfSyncWithParish,
  syncFrontpageWithParishSettings,
} from '../data/cmsDefaults';
import { canAccessPage, ROLE_PROFILES } from '../data/permissions';
import {
  clearLocalSessionUid,
  DEFAULT_LOCAL_PASSWORD,
  findLocalAccountByIdentifier,
  isValidLoginIdentifier,
  loadLocalAccounts,
  loadLocalDomainStore,
  loadLocalSessionUid,
  LocalDomainStore,
  LocalUserAccount,
  normalizeUsername,
  resolveLoginEmail,
  saveLocalAccounts,
  saveLocalDomainStore,
  saveLocalSessionUid,
  toLocalAuthUser,
  toSystemUser,
} from '../utils/localAuth';

const DRAFT_STORAGE_KEY = 'catevia_participant_draft_v1';

interface AppContextValue {
  // Authentication & RBAC (Local)
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  currentUser: LocalAuthUser | null;
  currentUserProfile: SystemUser | null;
  actualRole: UserRole;
  role: UserRole;
  isPreviewingRole: boolean;
  isAccountDeactivated: boolean;
  fatalFirestoreError: string | null;
  setRole: (role: UserRole) => void;
  signInWithCredentials: (identifier: string, password: string) => Promise<void>;
  clearAuthError: () => void;
  signOut: () => Promise<void>;
  isSeedingData: boolean;

  // Navigation & Public Website Mode
  siteMode: SiteMode;
  setSiteMode: (mode: SiteMode) => void;
  openPublicWebsite: () => void;
  openLoginScreen: () => void;
  openPortal: () => void;
  startPublicRegistration: (preselectedProgram?: ProgramType) => void;
  isSubmittingFrontpageRegistration: boolean;
  lastFrontpageRegistrationResult: FrontpageRegistrationResult | null;
  clearFrontpageRegistrationResult: () => void;
  submitFrontpageRegistration: (
    data: FrontpageRegistrationPayload,
    pendingUploads?: PendingUploadFile[],
    accountCredentials?: {
      identifier: string;
      password: string;
    }
  ) => Promise<FrontpageRegistrationResult | null>;
  activePage: PageId;
  navigate: (page: PageId) => void;
  isPageLoading: boolean;
  triggerPageRefresh: () => void;

  // Public Website & CMS Data
  frontpageContent: FrontpageContent;
  publicPrograms: PublicProgram[];
  updateFrontpageContent: (next: FrontpageContent, options?: { silent?: boolean }) => Promise<void>;
  createPublicProgram: (data: Omit<PublicProgram, 'id' | 'updatedAt'>) => Promise<void>;
  updatePublicProgram: (id: string, updates: Omit<PublicProgram, 'id' | 'updatedAt'>) => Promise<void>;
  deletePublicProgram: (id: string) => Promise<void>;
  togglePublicProgramPublished: (id: string) => Promise<void>;
  reorderPublicProgram: (id: string, direction: 'up' | 'down') => Promise<void>;

  // Domain Data
  participants: Participant[];
  classes: CatechesisClass[];
  approvals: ApprovalRequest[];
  materials: StudyMaterial[];
  users: SystemUser[];
  notifications: AppNotification[];
  settings: ParishSettings;

  // Global UI Modals
  isRegistrationWizardOpen: boolean;
  wizardPreselectedProgram: ProgramType | null;
  openRegistrationWizard: (preselectedProgram?: ProgramType) => void;
  closeRegistrationWizard: () => void;
  isGlobalSearchOpen: boolean;
  setGlobalSearchOpen: (open: boolean) => void;
  selectedParticipantIdFromSearch: string | null;
  clearSelectedParticipantFromSearch: () => void;
  jumpToParticipantDetail: (participantId: string) => void;

  // Draft Management
  participantDraft: ParticipantDraft | null;
  saveParticipantDraft: (draft: ParticipantDraft) => void;
  clearParticipantDraft: () => void;

  // Document Attachments
  loadParticipantAttachments: (participantId: string) => Promise<ParticipantAttachment[]>;
  uploadParticipantAttachment: (
    participantId: string,
    file: PendingUploadFile
  ) => Promise<ParticipantAttachment>;

  // CRUD Actions
  addParticipant: (
    data: Omit<Participant, 'id' | 'code' | 'registeredAt' | 'attendanceCount' | 'totalSessions'>,
    pendingUploads?: PendingUploadFile[]
  ) => Promise<void>;
  updateParticipant: (id: string, updates: Partial<Participant>) => Promise<void>;
  deleteParticipant: (id: string) => Promise<void>;
  bulkUpdateParticipantStatus: (ids: string[], status: ParticipantStatus) => Promise<void>;
  bulkDeleteParticipants: (ids: string[]) => Promise<void>;

  toggleSessionAttendance: (classId: string, sessionId: string, participantId: string) => Promise<void>;
  completeClassSession: (classId: string, sessionId: string) => Promise<void>;
  addClassSession: (classId: string, date: string, topic: string) => Promise<void>;

  submitApprovalRequest: (
    participantId: string,
    requestType: ApprovalRequest['requestType'],
    summaryNote: string
  ) => Promise<void>;
  decideApproval: (
    approvalId: string,
    decision: Exclude<ApprovalStatus, 'Menunggu'>,
    note: string
  ) => Promise<void>;

  toggleMaterialCompleted: (materialId: string) => Promise<void>;
  addMaterial: (material: Omit<StudyMaterial, 'id' | 'updatedAt'>) => Promise<void>;

  addUser: (
    user: Omit<SystemUser, 'id' | 'lastActive'> & { username?: string; password?: string }
  ) => Promise<void>;
  updateUserRole: (userId: string, role: UserRole) => Promise<void>;
  toggleUserActive: (userId: string) => Promise<void>;
  resetUserPassword: (userId: string, newPassword: string) => Promise<void>;

  updateSettings: (nextSettings: ParishSettings, options?: { silent?: boolean }) => Promise<void>;

  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  // Toasts
  toasts: ToastMessage[];
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [accounts, setAccounts] = useState<LocalUserAccount[]>(() => loadLocalAccounts());
  const [store, setStore] = useState<LocalDomainStore>(() => loadLocalDomainStore());

  const [sessionUid, setSessionUid] = useState<string | null>(() => loadLocalSessionUid());
  const [authReady] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [isSeedingData] = useState(false);
  const [fatalFirestoreError] = useState<string | null>(null);

  const [siteMode, setSiteMode] = useState<SiteMode>('public');
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [isPageLoading, setIsPageLoading] = useState(false);

  const [isRegistrationWizardOpen, setIsRegistrationWizardOpen] = useState(false);
  const [wizardPreselectedProgram, setWizardPreselectedProgram] = useState<ProgramType | null>(null);
  const [pendingPublicRegistration, setPendingPublicRegistration] = useState<{
    program?: ProgramType;
  } | null>(null);
  const [isSubmittingFrontpageRegistration, setIsSubmittingFrontpageRegistration] = useState(false);
  const [lastFrontpageRegistrationResult, setLastFrontpageRegistrationResult] =
    useState<FrontpageRegistrationResult | null>(null);
  const [isGlobalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [selectedParticipantIdFromSearch, setSelectedParticipantIdFromSearch] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const lastAutoSyncSigRef = useRef<string>('');

  const [participantDraft, setParticipantDraft] = useState<ParticipantDraft | null>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ParticipantDraft) : null;
    } catch {
      return null;
    }
  });

  // Persist local accounts & domain store on updates
  useEffect(() => {
    saveLocalAccounts(accounts);
  }, [accounts]);

  useEffect(() => {
    saveLocalDomainStore(store);
  }, [store]);

  const activeAccount = useMemo(
    () => (sessionUid ? accounts.find((acc) => acc.uid === sessionUid || acc.id === sessionUid) || null : null),
    [accounts, sessionUid]
  );

  const currentUser: LocalAuthUser | null = useMemo(
    () => (activeAccount ? toLocalAuthUser(activeAccount) : null),
    [activeAccount]
  );

  const currentUserProfile: SystemUser | null = useMemo(
    () => (activeAccount ? toSystemUser(activeAccount) : null),
    [activeAccount]
  );

  const isAccountDeactivated = Boolean(activeAccount && !activeAccount.active && activeAccount.username !== 'admin');
  const actualRole: UserRole = activeAccount && !isAccountDeactivated ? activeAccount.role : 'general';
  const role: UserRole = actualRole === 'admin' && previewRole ? previewRole : actualRole;
  const isPreviewingRole = actualRole === 'admin' && previewRole !== null && previewRole !== 'admin';

  const users = useMemo(
    () =>
      accounts
        .map(toSystemUser)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [accounts]
  );

  const materialProgressMap = useMemo(() => {
    if (!currentUser) return {};
    return store.materialProgressByUser[currentUser.uid] || {};
  }, [currentUser, store.materialProgressByUser]);

  const materials = useMemo(
    () =>
      store.materials.map((m) => ({
        ...m,
        completedByCurrentUser: Boolean(materialProgressMap[m.id]),
      })),
    [store.materials, materialProgressMap]
  );

  const participants = store.participants;
  const classes = store.classes;
  const approvals = store.approvals;
  const notifications = store.notifications;
  const settings = store.settings;
  const frontpageContent = store.frontpageContent;
  const publicPrograms = store.publicPrograms;

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const navigate = useCallback((page: PageId) => {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const setRole = useCallback(
    (nextRole: UserRole) => {
      if (actualRole !== 'admin') return;
      setPreviewRole(nextRole === 'admin' ? null : nextRole);
      if (!canAccessPage(nextRole, activePage)) {
        setActivePage('dashboard');
      }
      const meta = ROLE_PROFILES[nextRole];
      showToast({
        type: 'info',
        title: `Pratinjau tampilan: ${meta.label}`,
        description:
          nextRole === 'admin'
            ? 'Kembali ke tampilan penuh Administrator Paroki.'
            : 'Menampilkan antarmuka sesuai hak akses peran ini.',
      });
    },
    [activePage, actualRole, showToast]
  );

  const triggerPageRefresh = useCallback(() => {
    setIsPageLoading(true);
    window.setTimeout(() => setIsPageLoading(false), 260);
  }, []);

  // Keyboard shortcut Ctrl+K / Cmd+K (only active in authenticated portal view)
  useEffect(() => {
    if (!currentUser || isAccountDeactivated || siteMode !== 'portal') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentUser, isAccountDeactivated, siteMode]);

  // Auth Actions (100% Local Username/Email & Password)
  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithCredentials = useCallback(
    async (identifier: string, password: string) => {
      setAuthError(null);
      if (!isValidLoginIdentifier(identifier)) {
        setAuthError('Masukkan username (min. 3 karakter) atau alamat email yang valid.');
        return;
      }
      if (!password || password.length < 6) {
        setAuthError('Masukkan kata sandi akun Anda (minimal 6 karakter).');
        return;
      }

      setAuthLoading(true);
      try {
        const matched = findLocalAccountByIdentifier(accounts, identifier);
        if (!matched || matched.password !== password) {
          setAuthError('Username/email atau kata sandi tidak sesuai. Periksa kembali lalu coba lagi.');
          return;
        }

        if (!matched.active && matched.username !== 'admin') {
          setAuthError('Akun ini sedang dinonaktifkan. Hubungi Administrator untuk pengaktifan kembali.');
          return;
        }

        setAccounts((prev) =>
          prev.map((acc) =>
            acc.uid === matched.uid ? { ...acc, lastActive: 'Aktif sekarang' } : acc
          )
        );
        saveLocalSessionUid(matched.uid);
        setSessionUid(matched.uid);
        setPreviewRole(null);
        setActivePage('dashboard');
        setSiteMode('portal');
        showToast({
          type: 'success',
          title: `Selamat datang, ${matched.name}`,
          description: `Masuk sebagai ${ROLE_PROFILES[matched.role].label} (akun lokal).`,
        });
      } finally {
        setAuthLoading(false);
      }
    },
    [accounts, showToast]
  );

  const signOut = useCallback(async () => {
    clearLocalSessionUid();
    setSessionUid(null);
    setPreviewRole(null);
    setPendingPublicRegistration(null);
    setLastFrontpageRegistrationResult(null);
    setWizardPreselectedProgram(null);
    setIsRegistrationWizardOpen(false);
    setActivePage('dashboard');
    setSiteMode('public');
    showToast({ type: 'info', title: 'Anda telah keluar dari Catevia' });
  }, [showToast]);

  const openPublicWebsite = useCallback(() => {
    setSiteMode('public');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openLoginScreen = useCallback(() => {
    setSiteMode('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openPortal = useCallback(() => {
    if (currentUser) {
      setSiteMode('portal');
    } else {
      setSiteMode('login');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentUser]);

  const openRegistrationWizard = useCallback((preselectedProgram?: ProgramType) => {
    setWizardPreselectedProgram(preselectedProgram ?? null);
    setIsRegistrationWizardOpen(true);
  }, []);

  const closeRegistrationWizard = useCallback(() => {
    setIsRegistrationWizardOpen(false);
    setWizardPreselectedProgram(null);
  }, []);

  const startPublicRegistration = useCallback(
    (preselectedProgram?: ProgramType) => {
      setPendingPublicRegistration({ program: preselectedProgram });
      openLoginScreen();
    },
    [openLoginScreen]
  );

  // Fulfill pending public registration intent right after sign-in
  useEffect(() => {
    if (!pendingPublicRegistration || !currentUser || isAccountDeactivated) {
      return;
    }

    const intent = pendingPublicRegistration;
    setPendingPublicRegistration(null);
    setSiteMode('portal');

    if (actualRole === 'admin' || actualRole === 'operational') {
      openRegistrationWizard(intent.program);
      return;
    }

    if (actualRole === 'approver') {
      setActivePage('approvals');
      showToast({
        type: 'info',
        title: 'Masuk sebagai Pastor Paroki',
        description: 'Antrean persetujuan peserta siap ditinjau.',
      });
      return;
    }

    const alreadyRegistered = participants.some((p) => p.ownerUid === currentUser.uid);
    if (!alreadyRegistered) {
      setActivePage('dashboard');
      openRegistrationWizard(intent.program);
    } else {
      setActivePage('dashboard');
      showToast({
        type: 'info',
        title: 'Anda sudah terdaftar di program katekese',
        description: 'Pantau jadwal pertemuan dan kelengkapan berkas Anda di Beranda.',
      });
    }
  }, [
    actualRole,
    currentUser,
    isAccountDeactivated,
    openRegistrationWizard,
    participants,
    pendingPublicRegistration,
    showToast,
  ]);

  // Draft Management
  const saveParticipantDraft = useCallback(
    (draft: ParticipantDraft) => {
      setParticipantDraft(draft);
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      } catch {
        // Ignore storage errors
      }
      showToast({
        type: 'info',
        title: 'Draf pendaftaran tersimpan',
        description: 'Anda dapat melanjutkan pengisian formulir kapan saja.',
      });
    },
    [showToast]
  );

  const clearParticipantDraft = useCallback(() => {
    setParticipantDraft(null);
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Attachments CRUD (Local)
  const loadParticipantAttachments = useCallback(
    async (participantId: string): Promise<ParticipantAttachment[]> => {
      return store.attachmentsByParticipant[participantId] || [];
    },
    [store.attachmentsByParticipant]
  );

  const uploadParticipantAttachment = useCallback(
    async (participantId: string, file: PendingUploadFile): Promise<ParticipantAttachment> => {
      if (!currentUser) throw new Error('Pengguna belum masuk.');
      const uploaderName = (
        currentUserProfile?.name ||
        currentUser.displayName ||
        ROLE_PROFILES[role].personName
      ).slice(0, 120);

      const newAttachment: ParticipantAttachment = {
        id: file.docType,
        participantId,
        docType: file.docType,
        fileName: file.fileName.slice(0, 160),
        mimeType: file.mimeType,
        fileSizeBytes: Math.max(1, Math.round(file.fileSizeBytes)),
        previewDataUrl: file.previewDataUrl,
        uploadedByUid: currentUser.uid,
        uploadedByName: uploaderName,
        uploadedAt: new Date().toLocaleString('id-ID', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
      };

      setStore((prev) => {
        const existingList = prev.attachmentsByParticipant[participantId] || [];
        const nextList = [
          ...existingList.filter((item) => item.docType !== file.docType),
          newAttachment,
        ];

        const nextParticipants = prev.participants.map((p) => {
          if (p.id !== participantId) return p;
          const updatedDocs = { ...p.documents, [file.docType]: true };
          const allDocsReady =
            updatedDocs.ktpKk && updatedDocs.suratBaptisAtauRekomendasi && updatedDocs.pasFoto;
          const shouldReopenVerification =
            role === 'general' &&
            allDocsReady &&
            (p.status === 'Perlu Revisi' || p.status === 'Menunggu Verifikasi');
          return {
            ...p,
            documents: updatedDocs,
            status: shouldReopenVerification ? ('Menunggu Verifikasi' as ParticipantStatus) : p.status,
          };
        });

        return {
          ...prev,
          participants: nextParticipants,
          attachmentsByParticipant: {
            ...prev.attachmentsByParticipant,
            [participantId]: nextList,
          },
        };
      });

      showToast({
        type: 'success',
        title: 'Berkas berhasil diunggah',
        description: `${file.fileName} tersimpan dan dapat ditinjau oleh katekis serta Pastor Paroki.`,
      });

      return newAttachment;
    },
    [currentUser, currentUserProfile, role, showToast]
  );

  // Participants CRUD (Local)
  const addParticipant = useCallback(
    async (
      data: Omit<Participant, 'id' | 'code' | 'registeredAt' | 'attendanceCount' | 'totalSessions'>,
      pendingUploads: PendingUploadFile[] = []
    ) => {
      if (!currentUser) return;
      const participantId = `p-${Date.now()}`;
      const isSelfRegistration = actualRole === 'general' || role === 'general';
      const nextNum = 2601 + participants.length + 1;
      const code = isSelfRegistration
        ? `CTV-26-${String(Date.now()).slice(-4)}`
        : `CTV-${nextNum}`;
      const registeredAt = new Date().toISOString().slice(0, 10);

      const effectiveStatus: ParticipantStatus = isSelfRegistration
        ? 'Menunggu Verifikasi'
        : data.status;

      const docsFlags = { ...data.documents };
      pendingUploads.forEach((f) => {
        docsFlags[f.docType] = true;
      });

      const newParticipant: Participant = {
        id: participantId,
        code,
        fullName: data.fullName.trim().slice(0, 120),
        birthDate: data.birthDate,
        phone: data.phone.trim().slice(0, 30),
        email: (data.email || '-').trim().slice(0, 160),
        lingkungan: data.lingkungan.slice(0, 80),
        program: data.program,
        classId: data.classId,
        sponsorName: data.sponsorName.trim().slice(0, 120),
        status: effectiveStatus,
        attendanceCount: 0,
        totalSessions: 12,
        registeredAt,
        ownerUid: currentUser.uid,
        documents: docsFlags,
        notes: data.notes?.trim() ? data.notes.trim().slice(0, 600) : undefined,
      };

      const actorName = (
        currentUserProfile?.name ||
        currentUser.displayName ||
        ROLE_PROFILES[role].personName
      ).slice(0, 120);

      const uploadedAttachments: ParticipantAttachment[] = pendingUploads.map((file) => ({
        id: file.docType,
        participantId,
        docType: file.docType,
        fileName: file.fileName.slice(0, 160),
        mimeType: file.mimeType,
        fileSizeBytes: Math.max(1, Math.round(file.fileSizeBytes)),
        previewDataUrl: file.previewDataUrl,
        uploadedByUid: currentUser.uid,
        uploadedByName: actorName,
        uploadedAt: new Date().toLocaleString('id-ID', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
      }));

      setStore((prev) => {
        const nextApprovals = [...prev.approvals];
        const nextNotifications = [...prev.notifications];

        if (
          effectiveStatus === 'Menunggu Verifikasi' &&
          !isSelfRegistration &&
          (actualRole === 'admin' || actualRole === 'operational')
        ) {
          const docsComplete =
            docsFlags.ktpKk && docsFlags.suratBaptisAtauRekomendasi && docsFlags.pasFoto;
          nextApprovals.unshift({
            id: `apr-${Date.now()}`,
            code: `VER-2026-0${prev.approvals.length + 18}`,
            participantId,
            participantName: newParticipant.fullName,
            program: data.program,
            lingkungan: data.lingkungan,
            requestType: 'Verifikasi Berkas Pendaftaran',
            submittedBy: actorName,
            submittedByUid: currentUser.uid,
            submittedAt: registeredAt,
            status: 'Menunggu',
            attendanceSummary: '0 dari 12 pertemuan (Pendaftaran Baru)',
            documentsComplete: docsComplete,
            summaryNote:
              data.notes?.trim() || 'Pendaftaran peserta baru diajukan untuk verifikasi berkas.',
            history: [
              {
                id: `h-${Date.now()}`,
                date: new Date().toLocaleString('id-ID', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                }),
                actorName,
                actorRole: ROLE_PROFILES[role].personTitle,
                action: 'Mengajukan Verifikasi',
                note: 'Data peserta baru didaftarkan melalui formulir pendaftaran.',
              },
            ],
          });

          nextNotifications.unshift({
            id: `ntf-${Date.now()}`,
            title: `Verifikasi pendaftaran baru: ${newParticipant.fullName}`.slice(0, 160),
            description:
              `${actorName} mendaftarkan ${newParticipant.fullName} (${data.program}) untuk verifikasi berkas.`.slice(
                0,
                400
              ),
            timeLabel: 'Baru saja',
            read: false,
            targetPage: 'approvals',
            roles: ['admin', 'approver'],
          });
        }

        return {
          ...prev,
          participants: [newParticipant, ...prev.participants],
          attachmentsByParticipant:
            uploadedAttachments.length > 0
              ? {
                  ...prev.attachmentsByParticipant,
                  [participantId]: uploadedAttachments,
                }
              : prev.attachmentsByParticipant,
          approvals: nextApprovals,
          notifications: nextNotifications,
        };
      });

      clearParticipantDraft();
      showToast({
        type: 'success',
        title: isSelfRegistration
          ? 'Pendaftaran Anda berhasil dikirim'
          : 'Peserta berhasil didaftarkan',
        description: isSelfRegistration
          ? `Nomor registrasi ${code} tercatat dengan status Menunggu Verifikasi Sekretariat Paroki.`
          : `${data.fullName} (${code}) tersimpan di basis data lokal.`,
      });
    },
    [actualRole, clearParticipantDraft, currentUser, currentUserProfile, participants.length, role, showToast]
  );

  // Direct Frontpage Self-Registration (Local Auth)
  const executeFrontpageRegistration = useCallback(
    async (
      localUser: LocalAuthUser,
      data: FrontpageRegistrationPayload,
      pendingUploads: PendingUploadFile[] = []
    ): Promise<FrontpageRegistrationResult | null> => {
      const targetClass =
        classes.find((c) => c.id === data.classId) ||
        classes.find((c) => c.program === data.program) ||
        classes[0];

      if (!targetClass) {
        showToast({
          type: 'error',
          title: 'Kelas pembinaan belum tersedia',
          description:
            'Sekretariat Paroki belum membuka kelas aktif untuk program ini. Silakan hubungi Sekretariat.',
        });
        return null;
      }

      const participantId = `p-${Date.now()}`;
      const code = `CTV-26-${String(Date.now()).slice(-4)}`;
      const registeredAt = new Date().toISOString().slice(0, 10);
      const docsFlags = { ...data.documents };
      pendingUploads.forEach((f) => {
        docsFlags[f.docType] = true;
      });

      const newParticipant: Participant = {
        id: participantId,
        code,
        fullName: data.fullName.trim().slice(0, 120),
        birthDate: data.birthDate,
        phone: data.phone.trim().slice(0, 30),
        email: (data.email.trim() || localUser.email || '-').slice(0, 160),
        lingkungan: data.lingkungan.trim().slice(0, 80),
        program: data.program,
        classId: targetClass.id,
        sponsorName: data.sponsorName.trim().slice(0, 120),
        status: 'Menunggu Verifikasi',
        attendanceCount: 0,
        totalSessions: 12,
        registeredAt,
        ownerUid: localUser.uid,
        documents: docsFlags,
        notes: data.notes?.trim() ? data.notes.trim().slice(0, 600) : undefined,
      };

      const uploadedAttachments: ParticipantAttachment[] = pendingUploads.map((file) => ({
        id: file.docType,
        participantId,
        docType: file.docType,
        fileName: file.fileName.slice(0, 160),
        mimeType: file.mimeType,
        fileSizeBytes: Math.max(1, Math.round(file.fileSizeBytes)),
        previewDataUrl: file.previewDataUrl,
        uploadedByUid: localUser.uid,
        uploadedByName: localUser.displayName,
        uploadedAt: new Date().toLocaleString('id-ID', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
      }));

      setIsSubmittingFrontpageRegistration(true);
      try {
        setStore((prev) => ({
          ...prev,
          participants: [newParticipant, ...prev.participants],
          attachmentsByParticipant:
            uploadedAttachments.length > 0
              ? {
                  ...prev.attachmentsByParticipant,
                  [participantId]: uploadedAttachments,
                }
              : prev.attachmentsByParticipant,
        }));

        const result: FrontpageRegistrationResult = {
          participantId,
          code,
          fullName: newParticipant.fullName,
          program: data.program,
          className: targetClass.name,
          lingkungan: newParticipant.lingkungan,
          registeredAt,
          status: 'Menunggu Verifikasi',
        };
        setLastFrontpageRegistrationResult(result);
        clearParticipantDraft();
        showToast({
          type: 'success',
          title: 'Pendaftaran katekese berhasil dikirim',
          description: `Nomor registrasi Anda ${code}. Sekretariat Paroki akan memeriksa kelengkapan berkas Anda.`,
        });
        return result;
      } finally {
        setIsSubmittingFrontpageRegistration(false);
      }
    },
    [classes, clearParticipantDraft, showToast]
  );

  const submitFrontpageRegistration = useCallback(
    async (
      data: FrontpageRegistrationPayload,
      pendingUploads: PendingUploadFile[] = [],
      accountCredentials?: {
        identifier: string;
        password: string;
      }
    ): Promise<FrontpageRegistrationResult | null> => {
      if (currentUser && isAccountDeactivated) {
        showToast({
          type: 'error',
          title: 'Akun dinonaktifkan',
          description:
            'Akun Anda saat ini tidak aktif. Hubungi Sekretariat Paroki untuk mengaktifkan kembali.',
        });
        return null;
      }

      if (currentUser) {
        return executeFrontpageRegistration(currentUser, data, pendingUploads);
      }

      if (!accountCredentials) {
        showToast({
          type: 'warning',
          title: 'Masuk akun peserta terlebih dahulu',
          description:
            'Masukkan username/email dan kata sandi akun peserta yang diberikan oleh Admin Paroki.',
        });
        return null;
      }

      const { identifier, password } = accountCredentials;
      if (!isValidLoginIdentifier(identifier)) {
        showToast({
          type: 'warning',
          title: 'Username atau email tidak valid',
          description: 'Gunakan username (min. 3 karakter) atau alamat email yang valid.',
        });
        return null;
      }
      if (password.length < 6) {
        showToast({
          type: 'warning',
          title: 'Kata sandi belum lengkap',
          description: 'Masukkan kata sandi akun peserta Anda yang valid.',
        });
        return null;
      }

      const matched = findLocalAccountByIdentifier(accounts, identifier);
      if (!matched || matched.password !== password) {
        showToast({
          type: 'error',
          title: 'Gagal masuk ke akun peserta',
          description: 'Username/email atau kata sandi tidak sesuai.',
        });
        return null;
      }
      if (!matched.active && matched.username !== 'admin') {
        showToast({
          type: 'error',
          title: 'Akun dinonaktifkan',
          description: 'Akun ini sedang dinonaktifkan oleh Administrator Paroki.',
        });
        return null;
      }

      setAccounts((prev) =>
        prev.map((acc) =>
          acc.uid === matched.uid ? { ...acc, lastActive: 'Aktif sekarang' } : acc
        )
      );
      saveLocalSessionUid(matched.uid);
      setSessionUid(matched.uid);
      const localUser = toLocalAuthUser(matched);
      return executeFrontpageRegistration(localUser, data, pendingUploads);
    },
    [accounts, currentUser, executeFrontpageRegistration, isAccountDeactivated, showToast]
  );

  const updateParticipant = useCallback(
    async (id: string, updates: Partial<Participant>) => {
      setStore((prev) => ({
        ...prev,
        participants: prev.participants.map((p) => {
          if (p.id !== id) return p;
          return {
            ...p,
            ...(updates.fullName !== undefined ? { fullName: updates.fullName.slice(0, 120) } : {}),
            ...(updates.birthDate !== undefined ? { birthDate: updates.birthDate } : {}),
            ...(updates.phone !== undefined ? { phone: updates.phone.slice(0, 30) } : {}),
            ...(updates.email !== undefined ? { email: updates.email.slice(0, 160) } : {}),
            ...(updates.lingkungan !== undefined
              ? { lingkungan: updates.lingkungan.slice(0, 80) }
              : {}),
            ...(updates.program !== undefined ? { program: updates.program } : {}),
            ...(updates.classId !== undefined ? { classId: updates.classId } : {}),
            ...(updates.sponsorName !== undefined
              ? { sponsorName: updates.sponsorName.slice(0, 120) }
              : {}),
            ...(updates.status !== undefined ? { status: updates.status } : {}),
            ...(updates.attendanceCount !== undefined
              ? { attendanceCount: updates.attendanceCount }
              : {}),
            ...(updates.documents !== undefined ? { documents: updates.documents } : {}),
            ...(updates.notes !== undefined ? { notes: updates.notes.trim().slice(0, 600) } : {}),
          };
        }),
      }));

      showToast({
        type: 'success',
        title: 'Perubahan data disimpan',
        description: 'Informasi peserta telah diperbarui secara lokal.',
      });
    },
    [showToast]
  );

  const deleteParticipant = useCallback(
    async (id: string) => {
      const target = participants.find((p) => p.id === id);
      setStore((prev) => {
        const nextAttachments = { ...prev.attachmentsByParticipant };
        delete nextAttachments[id];
        return {
          ...prev,
          participants: prev.participants.filter((p) => p.id !== id),
          attachmentsByParticipant: nextAttachments,
          approvals: prev.approvals.filter((a) => a.participantId !== id),
        };
      });

      showToast({
        type: 'success',
        title: 'Data peserta dihapus',
        description: target ? `${target.fullName} telah dihapus dari basis data.` : 'Data dihapus.',
      });
    },
    [participants, showToast]
  );

  const bulkUpdateParticipantStatus = useCallback(
    async (ids: string[], status: ParticipantStatus) => {
      const idSet = new Set(ids);
      setStore((prev) => ({
        ...prev,
        participants: prev.participants.map((p) => (idSet.has(p.id) ? { ...p, status } : p)),
      }));
      showToast({
        type: 'success',
        title: 'Status massal diperbarui',
        description: `${ids.length} peserta diubah statusnya menjadi "${status}".`,
      });
    },
    [showToast]
  );

  const bulkDeleteParticipants = useCallback(
    async (ids: string[]) => {
      const idSet = new Set(ids);
      setStore((prev) => {
        const nextAttachments = { ...prev.attachmentsByParticipant };
        ids.forEach((id) => delete nextAttachments[id]);
        return {
          ...prev,
          participants: prev.participants.filter((p) => !idSet.has(p.id)),
          attachmentsByParticipant: nextAttachments,
          approvals: prev.approvals.filter((a) => !idSet.has(a.participantId)),
        };
      });
      showToast({
        type: 'success',
        title: `${ids.length} data peserta dihapus`,
        description: 'Daftar peserta telah diperbarui.',
      });
    },
    [showToast]
  );

  // Classes & Attendance CRUD
  const toggleSessionAttendance = useCallback(
    async (classId: string, sessionId: string, participantId: string) => {
      setStore((prev) => {
        let wasPresent = false;
        const nextClasses = prev.classes.map((cls) => {
          if (cls.id !== classId) return cls;
          return {
            ...cls,
            sessions: cls.sessions.map((ses) => {
              if (ses.id !== sessionId) return ses;
              wasPresent = ses.presentParticipantIds.includes(participantId);
              return {
                ...ses,
                presentParticipantIds: wasPresent
                  ? ses.presentParticipantIds.filter((x) => x !== participantId)
                  : [...ses.presentParticipantIds, participantId],
              };
            }),
          };
        });

        const nextParticipants = prev.participants.map((p) => {
          if (p.id !== participantId) return p;
          const nextCount = Math.max(
            0,
            Math.min(p.totalSessions, p.attendanceCount + (wasPresent ? -1 : 1))
          );
          return { ...p, attendanceCount: nextCount };
        });

        return {
          ...prev,
          classes: nextClasses,
          participants: nextParticipants,
        };
      });
    },
    []
  );

  const completeClassSession = useCallback(
    async (classId: string, sessionId: string) => {
      setStore((prev) => ({
        ...prev,
        classes: prev.classes.map((cls) =>
          cls.id === classId
            ? {
                ...cls,
                sessions: cls.sessions.map((ses) =>
                  ses.id === sessionId ? { ...ses, completed: true } : ses
                ),
              }
            : cls
        ),
      }));
      showToast({
        type: 'success',
        title: 'Daftar hadir pertemuan disimpan',
        description: 'Status pertemuan ditandai selesai.',
      });
    },
    [showToast]
  );

  const addClassSession = useCallback(
    async (classId: string, date: string, topic: string) => {
      setStore((prev) => ({
        ...prev,
        classes: prev.classes.map((cls) =>
          cls.id === classId
            ? {
                ...cls,
                sessions: [
                  ...cls.sessions,
                  {
                    id: `ses-${Date.now()}`,
                    date,
                    topic: topic.slice(0, 140),
                    completed: false,
                    presentParticipantIds: [],
                  },
                ].slice(0, 50),
              }
            : cls
        ),
      }));
      showToast({
        type: 'success',
        title: 'Jadwal pertemuan ditambahkan',
        description: `Topik "${topic}" telah dijadwalkan pada ${date}.`,
      });
    },
    [showToast]
  );

  // Approvals Workflow
  const submitApprovalRequest = useCallback(
    async (
      participantId: string,
      requestType: ApprovalRequest['requestType'],
      summaryNote: string
    ) => {
      if (!currentUser) return;
      const target = participants.find((p) => p.id === participantId);
      if (!target) return;

      const hasPending = approvals.some(
        (a) => a.participantId === participantId && a.status === 'Menunggu'
      );
      if (hasPending) {
        showToast({
          type: 'warning',
          title: 'Pengajuan masih dalam antrean',
          description: `${target.fullName} sudah memiliki pengajuan yang menunggu keputusan Pastor Paroki.`,
        });
        return;
      }

      const nowDate = new Date().toISOString().slice(0, 10);
      const nowStamp = new Date().toLocaleString('id-ID', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
      const actorName = (
        currentUserProfile?.name ||
        currentUser.displayName ||
        ROLE_PROFILES[role].personName
      ).slice(0, 120);
      const actorRoleLabel = ROLE_PROFILES[role].personTitle;
      const pct = Math.round((target.attendanceCount / Math.max(1, target.totalSessions)) * 100);
      const attendanceSummary =
        `${target.attendanceCount} dari ${target.totalSessions} pertemuan (${pct}%)`.slice(0, 120);
      const docsComplete =
        target.documents.ktpKk &&
        target.documents.suratBaptisAtauRekomendasi &&
        target.documents.pasFoto;
      const cleanNote = (
        summaryNote.trim() ||
        `Pengajuan ${requestType.toLowerCase()} untuk ${target.fullName} oleh ${actorName}.`
      ).slice(0, 600);
      const isResubmission = target.status === 'Perlu Revisi';

      setStore((prev) => {
        const newApproval: ApprovalRequest = {
          id: `apr-${Date.now()}`,
          code: `VER-2026-0${prev.approvals.length + 18}`,
          participantId: target.id,
          participantName: target.fullName.slice(0, 120),
          program: target.program,
          lingkungan: target.lingkungan.slice(0, 80),
          requestType,
          submittedBy: actorName,
          submittedByUid: currentUser.uid,
          submittedAt: nowDate,
          status: 'Menunggu',
          attendanceSummary,
          documentsComplete: docsComplete,
          summaryNote: cleanNote,
          history: [
            {
              id: `h-${Date.now()}`,
              date: nowStamp,
              actorName,
              actorRole: actorRoleLabel,
              action: isResubmission ? 'Mengajukan Ulang Setelah Revisi' : 'Mengajukan Persetujuan',
              note: cleanNote,
            },
          ],
        };

        const nextParticipants =
          target.status === 'Perlu Revisi'
            ? prev.participants.map((p) =>
                p.id === target.id
                  ? { ...p, status: 'Menunggu Verifikasi' as ParticipantStatus, notes: cleanNote }
                  : p
              )
            : prev.participants;

        const newNotif: AppNotification = {
          id: `ntf-${Date.now()}`,
          title: `${isResubmission ? 'Pengajuan ulang' : 'Pengajuan baru'}: ${target.fullName}`.slice(
            0,
            160
          ),
          description:
            `${actorName} mengajukan ${requestType} untuk ${target.fullName} (${target.program}).`.slice(
              0,
              400
            ),
          timeLabel: 'Baru saja',
          read: false,
          targetPage: 'approvals',
          roles: ['admin', 'approver'],
        };

        return {
          ...prev,
          participants: nextParticipants,
          approvals: [newApproval, ...prev.approvals],
          notifications: [newNotif, ...prev.notifications],
        };
      });

      showToast({
        type: 'success',
        title: isResubmission
          ? 'Pengajuan ulang dikirim ke Pastor Paroki'
          : 'Pengajuan dikirim ke Pastor Paroki',
        description: `${target.fullName} kini masuk antrean ${requestType}.`,
      });
    },
    [approvals, currentUser, currentUserProfile, participants, role, showToast]
  );

  const decideApproval = useCallback(
    async (
      approvalId: string,
      decision: Exclude<ApprovalStatus, 'Menunggu'>,
      note: string
    ) => {
      const target = approvals.find((a) => a.id === approvalId);
      if (!target) return;

      const actorName = (
        currentUserProfile?.name ||
        currentUser?.displayName ||
        ROLE_PROFILES[role].personName
      ).slice(0, 120);
      const actorRoleLabel = ROLE_PROFILES[role].personTitle;
      const nowDate = new Date().toISOString().slice(0, 10);
      const nowTime = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const actionLabel =
        decision === 'Disetujui'
          ? 'Menyetujui Pengajuan'
          : decision === 'Perlu Revisi'
            ? 'Meminta Revisi'
            : 'Menolak Pengajuan';

      const cleanNote = note.trim().slice(0, 600);
      const nextHistory = [
        ...target.history,
        {
          id: `h-${Date.now()}`,
          date: `${nowDate} ${nowTime}`,
          actorName,
          actorRole: actorRoleLabel,
          action: actionLabel,
          note: cleanNote,
        },
      ].slice(-25);

      const nextParticipantStatus: ParticipantStatus =
        decision === 'Disetujui'
          ? target.requestType === 'Kelayakan Penerimaan Sakramen'
            ? 'Siap Sakramen'
            : 'Aktif'
          : 'Perlu Revisi';

      const linkedParticipant = participants.find((p) => p.id === target.participantId);

      setStore((prev) => {
        const nextApprovals = prev.approvals.map((a) =>
          a.id === approvalId
            ? {
                ...a,
                status: decision,
                decisionNote: cleanNote,
                decidedAt: nowDate,
                decidedBy: actorName,
                history: nextHistory,
              }
            : a
        );

        const nextParticipants = prev.participants.map((p) =>
          p.id === target.participantId
            ? { ...p, status: nextParticipantStatus, notes: cleanNote }
            : p
        );

        const addedNotifications: AppNotification[] = [
          {
            id: `ntf-staff-${Date.now()}`,
            title: `${target.requestType}: ${target.participantName} (${decision})`.slice(0, 160),
            description:
              `${actorName} menetapkan status "${nextParticipantStatus}". ${cleanNote}`.slice(0, 400),
            timeLabel: 'Baru saja',
            read: false,
            targetPage: 'participants',
            roles: ['admin', 'operational'],
          },
        ];

        if (
          linkedParticipant &&
          linkedParticipant.ownerUid &&
          linkedParticipant.ownerUid !== currentUser?.uid
        ) {
          addedNotifications.push({
            id: `ntf-usr-${Date.now() + 1}`,
            title:
              decision === 'Disetujui'
                ? nextParticipantStatus === 'Siap Sakramen'
                  ? 'Selamat! Anda dinyatakan Siap Menerima Sakramen'
                  : 'Berkas pendaftaran Anda telah diverifikasi'
                : 'Berkas katekese Anda memerlukan perbaikan',
            description: (
              cleanNote || `Status pembinaan Anda diperbarui menjadi ${nextParticipantStatus}.`
            ).slice(0, 400),
            timeLabel: 'Baru saja',
            read: false,
            targetPage: 'dashboard',
            roles: ['general'],
            recipientUid: linkedParticipant.ownerUid,
          });
        }

        return {
          ...prev,
          approvals: nextApprovals,
          participants: nextParticipants,
          notifications: [...addedNotifications, ...prev.notifications],
        };
      });

      showToast({
        type:
          decision === 'Disetujui'
            ? 'success'
            : decision === 'Perlu Revisi'
              ? 'warning'
              : 'error',
        title: `Pengajuan ${decision.toLowerCase()}`,
        description: `Status peserta diperbarui menjadi "${nextParticipantStatus}" dan notifikasi telah dikirim.`,
      });
    },
    [approvals, currentUser, currentUserProfile, participants, role, showToast]
  );

  // Materials CRUD & Per-User Progress
  const toggleMaterialCompleted = useCallback(
    async (materialId: string) => {
      if (!currentUser) return;
      const uid = currentUser.uid;
      setStore((prev) => {
        const userMap = prev.materialProgressByUser[uid] || {};
        return {
          ...prev,
          materialProgressByUser: {
            ...prev.materialProgressByUser,
            [uid]: {
              ...userMap,
              [materialId]: !userMap[materialId],
            },
          },
        };
      });
      showToast({ type: 'success', title: 'Progres bacaan diperbarui' });
    },
    [currentUser, showToast]
  );

  const addMaterial = useCallback(
    async (material: Omit<StudyMaterial, 'id' | 'updatedAt'>) => {
      const newMat: StudyMaterial = {
        id: `mat-${Date.now()}`,
        title: material.title.slice(0, 160),
        program: material.program,
        sessionNumber: Math.min(100, Math.max(1, Math.round(material.sessionNumber))),
        durationMinutes: Math.min(300, Math.max(5, Math.round(material.durationMinutes))),
        author: material.author.slice(0, 120),
        updatedAt: new Date().toISOString().slice(0, 10),
        summary: material.summary.slice(0, 1000),
        keyPoints: material.keyPoints.slice(0, 20),
      };

      setStore((prev) => ({
        ...prev,
        materials: [newMat, ...prev.materials],
      }));

      showToast({
        type: 'success',
        title: 'Materi pembinaan dipublikasikan',
        description: `"${material.title}" kini tersimpan dan dapat diakses seluruh peserta.`,
      });
    },
    [showToast]
  );

  // Local Users CRUD (Admin)
  const addUser = useCallback(
    async (user: Omit<SystemUser, 'id' | 'lastActive'> & { username?: string; password?: string }) => {
      const resolvedEmail = resolveLoginEmail(user.email);
      const resolvedUsername = (user.username?.trim().toLowerCase() || normalizeUsername(user.email)).slice(
        0,
        40
      );

      const exists = accounts.some(
        (acc) =>
          acc.username.toLowerCase() === resolvedUsername ||
          acc.email.toLowerCase() === resolvedEmail
      );
      if (exists) {
        showToast({
          type: 'error',
          title: 'Username atau email sudah terdaftar',
          description: 'Gunakan username atau alamat email lain.',
        });
        throw new Error('Duplicate local account');
      }

      const targetUid = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const newAccount: LocalUserAccount = {
        id: targetUid,
        uid: targetUid,
        username: resolvedUsername,
        name: user.name.slice(0, 120),
        email: resolvedEmail.slice(0, 160),
        password: user.password && user.password.length >= 6 ? user.password : DEFAULT_LOCAL_PASSWORD,
        role: user.role,
        lingkungan: user.lingkungan.slice(0, 100),
        active: user.active,
        lastActive: 'Baru ditambahkan',
      };

      setAccounts((prev) => [...prev, newAccount]);

      showToast({
        type: 'success',
        title: 'Akun lokal berhasil ditambahkan',
        description: `${user.name} (username: ${resolvedUsername}) siap masuk secara lokal.`,
      });
    },
    [accounts, showToast]
  );

  const updateUserRole = useCallback(
    async (userId: string, nextRole: UserRole) => {
      setAccounts((prev) =>
        prev.map((acc) => (acc.id === userId || acc.uid === userId ? { ...acc, role: nextRole } : acc))
      );
      showToast({
        type: 'success',
        title: 'Peran pengguna diperbarui',
        description: `Hak akses diubah menjadi ${ROLE_PROFILES[nextRole].label}.`,
      });
    },
    [showToast]
  );

  const toggleUserActive = useCallback(
    async (userId: string) => {
      const target = accounts.find((u) => u.id === userId || u.uid === userId);
      if (!target) return;
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === userId || acc.uid === userId ? { ...acc, active: !acc.active } : acc
        )
      );
      showToast({
        type: target.active ? 'warning' : 'success',
        title: target.active ? 'Akun dinonaktifkan' : 'Akun diaktifkan kembali',
        description: `Status akses untuk ${target.name} telah diperbarui.`,
      });
    },
    [accounts, showToast]
  );

  const resetUserPassword = useCallback(
    async (userId: string, newPassword: string) => {
      const target = accounts.find((u) => u.id === userId || u.uid === userId);
      if (!target) return;
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === userId || acc.uid === userId ? { ...acc, password: newPassword } : acc
        )
      );
      showToast({
        type: 'success',
        title: 'Kata sandi lokal diperbarui',
        description: `Kata sandi untuk ${target.name} (@${target.username}) berhasil diubah.`,
      });
    },
    [accounts, showToast]
  );

  // Settings Update (Admin)
  const updateSettings = useCallback(
    async (nextSettings: ParishSettings, options?: { silent?: boolean }) => {
      setStore((prev) => ({
        ...prev,
        settings: { ...nextSettings },
      }));
      if (!options?.silent) {
        showToast({
          type: 'success',
          title: 'Pengaturan paroki disimpan',
          description: 'Konfigurasi tahun ajaran dan aturan katekese telah tersimpan secara lokal.',
        });
      }
    },
    [showToast]
  );

  // Public Frontpage CMS Actions
  const updateFrontpageContent = useCallback(
    async (next: FrontpageContent, options?: { silent?: boolean }) => {
      const sanitized: FrontpageContent = {
        parishLabel: next.parishLabel.trim().slice(0, 120),
        heroTitle: next.heroTitle.trim().slice(0, 160),
        heroSubtitle: next.heroSubtitle.trim().slice(0, 500),
        heroPrimaryCtaLabel: next.heroPrimaryCtaLabel.trim().slice(0, 60),
        heroSecondaryCtaLabel: next.heroSecondaryCtaLabel.trim().slice(0, 60),
        showScriptureSection: Boolean(next.showScriptureSection),
        scriptureHeading: next.scriptureHeading.trim().slice(0, 100),
        scriptureQuote: next.scriptureQuote.trim().slice(0, 500),
        scriptureSource: next.scriptureSource.trim().slice(0, 100),
        scriptureNote: next.scriptureNote.trim().slice(0, 300),
        programsEyebrow: next.programsEyebrow.trim().slice(0, 80),
        programsHeading: next.programsHeading.trim().slice(0, 140),
        programsSubtitle: next.programsSubtitle.trim().slice(0, 300),
        showRolesSection: Boolean(next.showRolesSection),
        rolesHeading: next.rolesHeading.trim().slice(0, 120),
        rolesSubtitle: next.rolesSubtitle.trim().slice(0, 300),
        roleHighlights: next.roleHighlights.slice(0, 8).map((item) => ({
          title: item.title.trim().slice(0, 80),
          description: item.description.trim().slice(0, 260),
          iconType: item.iconType,
        })),
        aboutTitle: next.aboutTitle.trim().slice(0, 160),
        aboutContent: next.aboutContent.trim().slice(0, 2000),
        aboutHighlights: next.aboutHighlights
          .map((s) => s.trim().slice(0, 240))
          .filter(Boolean)
          .slice(0, 12),
        guideTitle: next.guideTitle.trim().slice(0, 160),
        guideIntro: next.guideIntro.trim().slice(0, 500),
        guideSteps: next.guideSteps
          .filter((s) => s.title.trim().length > 0)
          .slice(0, 10)
          .map((s) => ({
            title: s.title.trim().slice(0, 120),
            description: s.description.trim().slice(0, 320),
          })),
        showFaqSection: Boolean(next.showFaqSection),
        faqs: next.faqs
          .filter((f) => f.question.trim().length > 0 && f.answer.trim().length > 0)
          .slice(0, 20)
          .map((f) => ({
            question: f.question.trim().slice(0, 200),
            answer: f.answer.trim().slice(0, 600),
          })),
        contactTitle: next.contactTitle.trim().slice(0, 140),
        contactDescription: next.contactDescription.trim().slice(0, 500),
        contactAddress: next.contactAddress.trim().slice(0, 300),
        contactHours: next.contactHours.trim().slice(0, 200),
        contactEmail: next.contactEmail.trim().slice(0, 160),
        contactPhone: next.contactPhone.trim().slice(0, 100),
        footerTagline: next.footerTagline.trim().slice(0, 180),
        footerCopyright: next.footerCopyright.trim().slice(0, 180),
      };

      setStore((prev) => ({
        ...prev,
        frontpageContent: sanitized,
      }));

      if (!options?.silent) {
        showToast({
          type: 'success',
          title: 'Konten halaman depan diperbarui',
          description: 'Perubahan langsung tampil di Website Publik Catevia.',
        });
      }
    },
    [showToast]
  );

  // Keep frontpage aligned with Parish Settings automatically
  useEffect(() => {
    const canWriteCms =
      Boolean(currentUser) &&
      !isAccountDeactivated &&
      (actualRole === 'admin' || actualRole === 'operational');
    if (!canWriteCms) return;
    if (!isFrontpageOutOfSyncWithParish(frontpageContent, settings)) return;

    const sig = `${settings.parishName}|${settings.contactEmail}|${settings.contactPhone}|${frontpageContent.parishLabel}|${frontpageContent.aboutTitle}|${frontpageContent.footerCopyright}`;
    if (lastAutoSyncSigRef.current === sig) return;
    lastAutoSyncSigRef.current = sig;

    const synced = syncFrontpageWithParishSettings(frontpageContent, settings);
    void updateFrontpageContent(synced, { silent: true });
  }, [currentUser, isAccountDeactivated, actualRole, settings, frontpageContent, updateFrontpageContent]);

  const createPublicProgram = useCallback(
    async (data: Omit<PublicProgram, 'id' | 'updatedAt'>) => {
      const id = `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const clampedOrder = Math.max(0, Math.min(500, Math.round(data.displayOrder || 1)));
      const newProg: PublicProgram = {
        id,
        name: data.name.trim().slice(0, 140),
        iconType: data.iconType,
        audience: data.audience.trim().slice(0, 140),
        mode: data.mode.trim().slice(0, 120),
        scheduleSummary: data.scheduleSummary.trim().slice(0, 180),
        status: data.status,
        summary: data.summary.trim().slice(0, 300),
        overview: data.overview.trim().slice(0, 1200),
        learnItems: data.learnItems.map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 12),
        requirements: data.requirements
          .map((x) => x.trim().slice(0, 220))
          .filter(Boolean)
          .slice(0, 12),
        documents: data.documents.map((x) => x.trim().slice(0, 220)).filter(Boolean).slice(0, 12),
        policyNote: data.policyNote.trim().slice(0, 500),
        linkedProgram: data.linkedProgram,
        published: Boolean(data.published),
        displayOrder: clampedOrder,
        updatedAt: new Date().toLocaleDateString('id-ID'),
      };

      setStore((prev) => ({
        ...prev,
        publicPrograms: [...prev.publicPrograms, newProg].sort(
          (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)
        ),
      }));

      showToast({
        type: 'success',
        title: 'Program publik ditambahkan',
        description: `${data.name.trim()} kini tersedia di manajemen program CMS.`,
      });
    },
    [showToast]
  );

  const updatePublicProgram = useCallback(
    async (id: string, updates: Omit<PublicProgram, 'id' | 'updatedAt'>) => {
      const clampedOrder = Math.max(0, Math.min(500, Math.round(updates.displayOrder || 1)));
      setStore((prev) => ({
        ...prev,
        publicPrograms: prev.publicPrograms
          .map((p) =>
            p.id === id
              ? {
                  ...p,
                  name: updates.name.trim().slice(0, 140),
                  iconType: updates.iconType,
                  audience: updates.audience.trim().slice(0, 140),
                  mode: updates.mode.trim().slice(0, 120),
                  scheduleSummary: updates.scheduleSummary.trim().slice(0, 180),
                  status: updates.status,
                  summary: updates.summary.trim().slice(0, 300),
                  overview: updates.overview.trim().slice(0, 1200),
                  learnItems: updates.learnItems
                    .map((x) => x.trim().slice(0, 200))
                    .filter(Boolean)
                    .slice(0, 12),
                  requirements: updates.requirements
                    .map((x) => x.trim().slice(0, 220))
                    .filter(Boolean)
                    .slice(0, 12),
                  documents: updates.documents
                    .map((x) => x.trim().slice(0, 220))
                    .filter(Boolean)
                    .slice(0, 12),
                  policyNote: updates.policyNote.trim().slice(0, 500),
                  linkedProgram: updates.linkedProgram,
                  published: Boolean(updates.published),
                  displayOrder: clampedOrder,
                  updatedAt: new Date().toLocaleDateString('id-ID'),
                }
              : p
          )
          .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)),
      }));

      showToast({
        type: 'success',
        title: 'Program publik diperbarui',
        description: `Informasi ${updates.name.trim()} telah disimpan secara lokal.`,
      });
    },
    [showToast]
  );

  const deletePublicProgram = useCallback(
    async (id: string) => {
      const target = publicPrograms.find((p) => p.id === id);
      setStore((prev) => ({
        ...prev,
        publicPrograms: prev.publicPrograms.filter((p) => p.id !== id),
      }));
      showToast({
        type: 'info',
        title: 'Program publik dihapus',
        description: target ? `${target.name} dihapus dari halaman depan.` : undefined,
      });
    },
    [publicPrograms, showToast]
  );

  const togglePublicProgramPublished = useCallback(
    async (id: string) => {
      const target = publicPrograms.find((p) => p.id === id);
      if (!target) return;
      setStore((prev) => ({
        ...prev,
        publicPrograms: prev.publicPrograms.map((p) =>
          p.id === id ? { ...p, published: !p.published } : p
        ),
      }));
      showToast({
        type: 'success',
        title: target.published ? 'Program disembunyikan (Draf)' : 'Program dipublikasikan',
        description: `${target.name} ${
          target.published ? 'tidak lagi tampil di halaman depan.' : 'kini tampil di Website Publik.'
        }`,
      });
    },
    [publicPrograms, showToast]
  );

  const reorderPublicProgram = useCallback(
    async (id: string, direction: 'up' | 'down') => {
      setStore((prev) => {
        const sorted = [...prev.publicPrograms].sort(
          (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)
        );
        const index = sorted.findIndex((p) => p.id === id);
        if (index === -1) return prev;
        const swapIndex = direction === 'up' ? index - 1 : index + 1;
        if (swapIndex < 0 || swapIndex >= sorted.length) return prev;

        const current = sorted[index];
        const neighbor = sorted[swapIndex];
        const nextCurrentOrder = swapIndex + 1;
        const nextNeighborOrder = index + 1;

        return {
          ...prev,
          publicPrograms: prev.publicPrograms
            .map((p) => {
              if (p.id === current.id) return { ...p, displayOrder: nextCurrentOrder };
              if (p.id === neighbor.id) return { ...p, displayOrder: nextNeighborOrder };
              return p;
            })
            .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)),
        };
      });
    },
    []
  );

  // Notifications
  const markNotificationRead = useCallback(async (id: string) => {
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.roles.includes(role) ? { ...n, read: true } : n
      ),
    }));
    showToast({ type: 'info', title: 'Semua notifikasi ditandai sudah dibaca' });
  }, [role, showToast]);

  const jumpToParticipantDetail = useCallback((participantId: string) => {
    setSelectedParticipantIdFromSearch(participantId);
    setActivePage('participants');
    setGlobalSearchOpen(false);
  }, []);

  return (
    <AppContext.Provider
      value={{
        authReady,
        authLoading,
        authError,
        currentUser,
        currentUserProfile,
        actualRole,
        role,
        isPreviewingRole,
        isAccountDeactivated,
        fatalFirestoreError,
        setRole,
        signInWithCredentials,
        clearAuthError,
        signOut,
        isSeedingData,
        siteMode,
        setSiteMode,
        openPublicWebsite,
        openLoginScreen,
        openPortal,
        startPublicRegistration,
        isSubmittingFrontpageRegistration,
        lastFrontpageRegistrationResult,
        clearFrontpageRegistrationResult: () => setLastFrontpageRegistrationResult(null),
        submitFrontpageRegistration,
        activePage,
        navigate,
        isPageLoading,
        triggerPageRefresh,
        frontpageContent,
        publicPrograms,
        updateFrontpageContent,
        createPublicProgram,
        updatePublicProgram,
        deletePublicProgram,
        togglePublicProgramPublished,
        reorderPublicProgram,
        participants,
        classes,
        approvals,
        materials,
        users,
        notifications,
        settings,
        isRegistrationWizardOpen,
        wizardPreselectedProgram,
        openRegistrationWizard,
        closeRegistrationWizard,
        isGlobalSearchOpen,
        setGlobalSearchOpen,
        selectedParticipantIdFromSearch,
        clearSelectedParticipantFromSearch: () => setSelectedParticipantIdFromSearch(null),
        jumpToParticipantDetail,
        participantDraft,
        saveParticipantDraft,
        clearParticipantDraft,
        loadParticipantAttachments,
        uploadParticipantAttachment,
        addParticipant,
        updateParticipant,
        deleteParticipant,
        bulkUpdateParticipantStatus,
        bulkDeleteParticipants,
        toggleSessionAttendance,
        completeClassSession,
        addClassSession,
        submitApprovalRequest,
        decideApproval,
        toggleMaterialCompleted,
        addMaterial,
        addUser,
        updateUserRole,
        toggleUserActive,
        resetUserPassword,
        updateSettings,
        markNotificationRead,
        markAllNotificationsRead,
        toasts,
        showToast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
