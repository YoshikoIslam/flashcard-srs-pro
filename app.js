import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const DEFAULT_USER_SETTINGS = {
    winning_streak: 2,
    new_streak: 2,
    level_1_days: 1,
    level_2_days: 2,
    level_3_days: 5,
    level_4_days: 9,
    level_5_days: 14,
    level_6_days: 20,
    daily_challenge_limit: 100,
    new_cards_limit: 5,
    exploring_new_db_count: 3,
    exploring_new_cards_per_db: 10,
    exploring_mode: 'top_dbs',
    exploring_weighted_limit: 30,
    exploring_excluded_decks: []
};

const ENGLISH_MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

function formatShortDate(dateStr) {
    const parts = String(dateStr || '').split('-');
    if (parts.length !== 3) return String(dateStr || '-');
    const monthIndex = parseInt(parts[1], 10) - 1;
    const dayNum = parseInt(parts[2], 10);
    if (Number.isNaN(monthIndex) || Number.isNaN(dayNum) || monthIndex < 0 || monthIndex > 11) {
        return String(dateStr);
    }
    return `${dayNum} ${ENGLISH_MONTHS[monthIndex]}`;
}

function formatSignedPercent(val) {
    const normalized = Math.abs(val) < 0.0005 ? 0 : val;
    const sign = normalized >= 0 ? '+' : '';
    return `${sign}${normalized.toFixed(2)}%`;
}

document.addEventListener('DOMContentLoaded', async () => {
    function getLocalDate(dateObj = new Date()) {
        return dateObj.getFullYear() + '-' +
               String(dateObj.getMonth() + 1).padStart(2, '0') + '-' +
               String(dateObj.getDate()).padStart(2, '0');
    }

    let combinedDueQueue = [];
    let currentItem = null;
    let isAnswerVisible = false;
    let recentCardTracker = [];
    let hasUnsavedChanges = false;
    let currentUser = null;
    let loadedUserId = null;
    let availableDecks = [];
    let catalogueDecks = [];
    let selectedDecks = [];
    let modalMode = 'add';
    let globalTotalCards = 0;
    let globalTotalDue = 0;
    let chunkInitialCount = 0;
    let pendingSaves = [];
    let deckToRename = null;
    let bulkEditingDeck = null;
    let bulkOriginalCards = [];
    let deckStatsMap = new Map();
    const DAILY_CHALLENGE_ID = '__daily_challenge__';
    const EXPLORING_NEW_ID = '__exploring_new__';
    let isDailyChallengeActive = false;
    let isExploringNewActive = false;
    let dailyChallengeState = null; // { date, selectedIds: [], completedIds: [] }
    let exploringNewState = null; // { date, selectedIds: [], completedIds: [] }
    let dailyChallengeSyncChain = Promise.resolve();
    let exploringNewSyncChain = Promise.resolve();
    let observationState = null;
    let observationSyncChain = Promise.resolve();
    let userSettings = { ...DEFAULT_USER_SETTINGS };

    // Auth & Shell Elements
    const authGate = document.getElementById('auth-gate');
    const appShell = document.getElementById('app-shell');
    const authEmail = document.getElementById('auth-email');
    const authPassword = document.getElementById('auth-password');
    const authStatus = document.getElementById('auth-status');
    const authFeedback = document.getElementById('auth-feedback');
    const loginBtn = document.getElementById('login-btn');
    const signupBtn = document.getElementById('signup-btn');
    const logoutBtn = document.getElementById('logout-btn');

    // Corner Menu Elements
    const cornerMenuWrapper = document.getElementById('corner-menu-wrapper');
    const cornerMenuBtn = document.getElementById('corner-menu-btn');
    const cornerMenuDropdown = document.getElementById('corner-menu-dropdown');
    const menuUserEmail = document.getElementById('menu-user-email');
    const menuCreateDbBtn = document.getElementById('menu-create-db-btn');
    const menuManageDecksBtn = document.getElementById('menu-manage-decks-btn');
    const menuSettingsBtn = document.getElementById('menu-settings-btn');
    const menuObservationBtn = document.getElementById('menu-observation-btn');
    const menuExportScoreBtn = document.getElementById('menu-export-score-btn');
    const menuExportAllBtn = document.getElementById('menu-export-all-btn');

    // Setup Page Elements
    const setupPage = document.getElementById('setup-page');
    const deckListContainer = document.getElementById('deck-list-container');
    const startLearningBtn = document.getElementById('start-learning-btn');
    const stickySummaryTitle = document.getElementById('sticky-summary-title');
    const stickySummarySub = document.getElementById('sticky-summary-sub');
    const messageArea = document.getElementById('message-area');
    const browseCatalogueBtn = document.getElementById('browse-catalogue-btn');

    // Manage / Edit Databases Modal Elements
    const manageDecksModal = document.getElementById('manage-decks-modal');
    const manageDeckSelect = document.getElementById('manage-deck-select');
    const manageDeckInfo = document.getElementById('manage-deck-info');
    const btnManageBulkEdit = document.getElementById('btn-manage-bulk-edit');
    const btnManageRename = document.getElementById('btn-manage-rename');
    const btnManageDelete = document.getElementById('btn-manage-delete');
    const btnManageDecksClose = document.getElementById('btn-manage-decks-close');
    const btnManageDecksDone = document.getElementById('btn-manage-decks-done');

    // Personal DB Modal Elements
    const personalDbModal = document.getElementById('personal-db-modal');
    const createDbName = document.getElementById('create-db-name');
    const createDbFile = document.getElementById('create-db-file');
    const createDbText = document.getElementById('create-db-text');
    const createDbFeedback = document.getElementById('create-db-feedback');
    const createDbBtn = document.getElementById('create-db-btn');
    const btnCreateDbCancel = document.getElementById('btn-create-db-cancel');
    const btnCreateDbClose = document.getElementById('btn-create-db-close');

    // Settings Hub Modal Elements
    const settingsModal = document.getElementById('settings-modal');
    const settingsModalTitle = document.getElementById('settings-modal-title');
    const settingsSearchInput = document.getElementById('settings-search-input');
    const btnSettingsClose = document.getElementById('btn-settings-close');
    const settingsNavItems = Array.from(document.querySelectorAll('.settings-nav-item[data-settings-nav]'));
    const settingsViewSrs = document.getElementById('settings-view-srs');
    const settingsViewPractice = document.getElementById('settings-view-practice');
    const settingsViewAppearance = document.getElementById('settings-view-appearance');
    const hubSummarySrs = document.getElementById('hub-summary-srs');
    const hubSummaryPractice = document.getElementById('hub-summary-practice');
    const hubSummaryAppearance = document.getElementById('hub-summary-appearance');
    const settingsWinningStreak = document.getElementById('settings-winning-streak');
    const settingsNewStreak = document.getElementById('settings-new-streak');
    const settingsDailyChallengeLimit = document.getElementById('settings-daily-challenge-limit');
    const settingsNewCardsLimit = document.getElementById('settings-new-cards-limit');
    const settingsExploringDbCount = document.getElementById('settings-exploring-db-count');
    const settingsExploringCardsPerDb = document.getElementById('settings-exploring-cards-per-db');
    const settingsExploringWeightedLimit = document.getElementById('settings-exploring-weighted-limit');
    const choiceExploringWeighted = document.getElementById('choice-exploring-weighted');
    const choiceExploringTopDbs = document.getElementById('choice-exploring-topdbs');
    const exploringWeightedFields = document.getElementById('exploring-weighted-fields');
    const exploringTopDbsFields = document.getElementById('exploring-topdbs-fields');
    const settingsExcludeDbList = document.getElementById('settings-exclude-db-list');
    const settingsExcludeDropdownBtn = document.getElementById('settings-exclude-dropdown-btn');
    const settingsExcludeCount = document.getElementById('settings-exclude-count');
    const choiceThemeLight = document.getElementById('choice-theme-light');
    const choiceThemeDark = document.getElementById('choice-theme-dark');
    const settingsLevelInputs = {
        1: document.getElementById('settings-level-1'),
        2: document.getElementById('settings-level-2'),
        3: document.getElementById('settings-level-3'),
        4: document.getElementById('settings-level-4'),
        5: document.getElementById('settings-level-5'),
        6: document.getElementById('settings-level-6')
    };
    const settingsStatus = document.getElementById('settings-status');
    const btnSettingsSave = document.getElementById('btn-settings-save');
    const btnSettingsCancel = document.getElementById('btn-settings-cancel');

    // Data Observation Modal Elements
    const observationModal = document.getElementById('observation-modal');
    const obsStatus = document.getElementById('obs-status');
    const obsDeckSummaryBody = document.getElementById('obs-deck-summary-body');
    const obsDailyProgressBody = document.getElementById('obs-daily-progress-body');
    const btnObsRefresh = document.getElementById('btn-obs-refresh');
    const btnObsClose = document.getElementById('btn-obs-close');
    const btnObsCloseTop = document.getElementById('btn-obs-close-top');

    // Export Specific Score Modal Elements
    const exportScoreModal = document.getElementById('export-score-modal');
    const exportScoreDeckList = document.getElementById('export-score-deck-list');
    const exportScoreStatus = document.getElementById('export-score-status');
    const btnExportScoreCancel = document.getElementById('btn-export-score-cancel');
    const btnExportScoreClose = document.getElementById('btn-export-score-close');

    // Player Page Elements
    const playerPage = document.getElementById('player-page');
    const backBtn = document.getElementById('back-btn');
    const deleteBtn = document.getElementById('delete-btn');
    const syncBtn = document.getElementById('sync-btn');
    const cloudSyncStatus = document.getElementById('cloud-sync-status');
    const sessionProgressFill = document.getElementById('session-progress-fill');
    const canvas = document.getElementById('flashcard-canvas');
    const ctx = canvas.getContext('2d');
    const showAnswerBtn = document.getElementById('show-answer-btn');
    const rapidPassBtn = document.getElementById('btn-rapid-pass');
    const addGkBtn = document.getElementById('add-gk-btn');
    const moveGkBtn = document.getElementById('move-gk-btn');
    const editGkBtn = document.getElementById('edit-gk-btn');
    const loadMoreBtn = document.getElementById('load-more-btn');
    const mainControls = document.getElementById('main-controls');
    const feedbackBtns2 = document.getElementById('feedback-btns-2');

    // GK & Rename & Bulk Edit Modals
    const gkModal = document.getElementById('gk-modal');
    const modalTitle = document.getElementById('modal-title');
    const modalInput = document.getElementById('modal-input');
    const modalDeckSelectContainer = document.getElementById('modal-deck-select-container');
    const modalDeckSelectLabel = document.getElementById('modal-deck-select-label');
    const modalDeckSelect = document.getElementById('modal-deck-select');
    const moveCardPreview = document.getElementById('move-card-preview');
    const btnModalSave = document.getElementById('btn-modal-save');
    const btnModalCancel = document.getElementById('btn-modal-cancel');

    const renameModal = document.getElementById('rename-modal');
    const renameInput = document.getElementById('rename-input');
    const btnRenameCancel = document.getElementById('btn-rename-cancel');
    const btnRenameSave = document.getElementById('btn-rename-save');

    const bulkEditModal = document.getElementById('bulk-edit-modal');
    const bulkEditTitle = document.getElementById('bulk-edit-title');
    const bulkEditCount = document.getElementById('bulk-edit-count');
    const bulkEditTextarea = document.getElementById('bulk-edit-textarea');
    const bulkEditStatus = document.getElementById('bulk-edit-status');
    const btnBulkCancel = document.getElementById('btn-bulk-cancel');
    const btnBulkSave = document.getElementById('btn-bulk-save');

    // Next Chunk Modal Elements
    const nextChunkModal = document.getElementById('next-chunk-modal');
    const nextChunkDeckList = document.getElementById('next-chunk-deck-list');
    const btnNextChunkClose = document.getElementById('btn-next-chunk-close');
    const btnNextChunkCancel = document.getElementById('btn-next-chunk-cancel');
    const btnNextChunkConfirm = document.getElementById('btn-next-chunk-confirm');

    // Confirm Modal & Toast Container
    const confirmModal = document.getElementById('confirm-modal');
    const confirmModalTitle = document.getElementById('confirm-modal-title');
    const confirmModalMessage = document.getElementById('confirm-modal-message');
    const btnConfirmCancel = document.getElementById('btn-confirm-cancel');
    const btnConfirmOk = document.getElementById('btn-confirm-ok');
    const toastContainer = document.getElementById('toast-container');

    const allModals = [
        personalDbModal,
        manageDecksModal,
        settingsModal,
        observationModal,
        nextChunkModal,
        exportScoreModal,
        gkModal,
        renameModal,
        bulkEditModal,
        confirmModal
    ];

    function isAnyModalOpen() {
        return allModals.some(m => m && m.style.display === 'flex');
    }

    function showToast(message, type = 'info') {
        if (!toastContainer) return;
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        toastContainer.appendChild(toast);
        setTimeout(() => {
            toast.remove();
        }, 3600);
    }

    function showConfirm(title, message, okLabel = 'Confirm', isDanger = true) {
        return new Promise((resolve) => {
            confirmModalTitle.textContent = title;
            confirmModalMessage.textContent = message;
            btnConfirmOk.textContent = okLabel;
            btnConfirmOk.className = isDanger ? 'btn btn-danger' : 'btn btn-primary';
            confirmModal.style.display = 'flex';

            const cleanup = (result) => {
                confirmModal.style.display = 'none';
                btnConfirmOk.onclick = null;
                btnConfirmCancel.onclick = null;
                resolve(result);
            };

            btnConfirmOk.onclick = () => cleanup(true);
            btnConfirmCancel.onclick = () => cleanup(false);
        });
    }

    function closeCornerMenu() {
        if (cornerMenuDropdown) cornerMenuDropdown.classList.remove('open');
        if (cornerMenuBtn) cornerMenuBtn.setAttribute('aria-expanded', 'false');
    }

    if (cornerMenuBtn && cornerMenuDropdown) {
        cornerMenuBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = cornerMenuDropdown.classList.toggle('open');
            cornerMenuBtn.setAttribute('aria-expanded', String(isOpen));
        });

        document.addEventListener('click', (e) => {
            if (cornerMenuWrapper && !cornerMenuWrapper.contains(e.target)) {
                closeCornerMenu();
            }
        });
    }

    function getTargetCanvasSize() {
        const isMobile = window.innerWidth <= 600;
        return isMobile ? { w: 480, h: 480 } : { w: 700, h: 350 };
    }

    function updateCanvasSize() {
        const target = getTargetCanvasSize();
        if (canvas.width !== target.w || canvas.height !== target.h) {
            canvas.width = target.w;
            canvas.height = target.h;
        }
    }

    function getThemeColors() {
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        return {
            isDark,
            q: isDark ? '#f8fafc' : '#0f172a',
            a: isDark ? '#4ade80' : '#059669',
            hint: isDark ? '#94a3b8' : '#64748b',
            divider: isDark ? '#334155' : '#e2e8f0',
            cardBg: isDark ? '#162032' : '#ffffff'
        };
    }

    window.onThemeChanged = function() {
        if (playerPage.style.display === 'block') drawFlashcard();
    };

    window.addEventListener('resize', () => {
        const target = getTargetCanvasSize();
        if (canvas.width !== target.w || canvas.height !== target.h) {
            updateCanvasSize();
            if (playerPage.style.display === 'block') drawFlashcard();
        }
    });

    window.addEventListener('beforeunload', (e) => {
        if (hasUnsavedChanges || pendingSaves.length > 0) {
            e.preventDefault();
            e.returnValue = 'You have unsaved progress! Please wait or click Save to Cloud before leaving.';
        }
    });

    const CLOUD_CONFIGURED = !SUPABASE_URL.includes('YOUR_PROJECT') && !SUPABASE_PUBLISHABLE_KEY.includes('YOUR_SUPABASE');

    function setCloudStatus(text, type = 'info-message') {
        if (cloudSyncStatus) {
            cloudSyncStatus.textContent = text;
            cloudSyncStatus.className = type;
        }
    }

    function setAuthFeedback(text, type = 'info') {
        if (!authFeedback) return;
        authFeedback.textContent = text;
        authFeedback.style.color = type === 'error'
            ? 'var(--btn-fail-bg)'
            : (type === 'success' ? 'var(--btn-pass-bg)' : 'var(--text-secondary)');
    }

    function setStartButtonContent(text, disabled) {
        startLearningBtn.disabled = disabled;
        startLearningBtn.textContent = text;
    }

    function resetSessionState() {
        combinedDueQueue = [];
        selectedDecks = [];
        availableDecks = [];
        deckStatsMap = new Map();
        currentItem = null;
        isAnswerVisible = false;
        recentCardTracker = [];
        globalTotalCards = 0;
        globalTotalDue = 0;
        chunkInitialCount = 0;
        hasUnsavedChanges = false;
        isDailyChallengeActive = false;
        isExploringNewActive = false;
        dailyChallengeState = null;
        exploringNewState = null;
        observationState = null;
        userSettings = { ...DEFAULT_USER_SETTINGS };
        document.body.classList.remove('player-active');
        playerPage.style.display = 'none';
        setupPage.style.display = 'block';
        updateMessage('', '');
        if (browseCatalogueBtn) browseCatalogueBtn.style.display = 'inline-flex';
        closeCornerMenu();
        allModals.forEach(m => { if (m) m.style.display = 'none'; });
    }

    function updateAuthUI() {
        const signedIn = !!currentUser;

        if (signedIn) {
            authGate.style.display = 'none';
            appShell.style.display = 'block';
            if (menuUserEmail) menuUserEmail.textContent = currentUser.email || '';
            browseCatalogueBtn.style.display = 'inline-flex';
        } else {
            authGate.style.display = 'flex';
            appShell.style.display = 'none';
            authStatus.textContent = 'Sign in or create an account to sync progress across devices.';
            authStatus.className = 'info-message';
            authEmail.disabled = false;
            authPassword.disabled = false;
            deckListContainer.innerHTML = '<p style="font-size:0.9rem; color:var(--text-secondary); margin:0;">Loading your databases...</p>';
            setStartButtonContent('Select Database to Start', true);
        }
    }

    function getEffectiveWinningStreak() {
        return (Number.isInteger(userSettings.winning_streak) && userSettings.winning_streak >= 1)
            ? userSettings.winning_streak
            : DEFAULT_USER_SETTINGS.winning_streak;
    }

    function getEffectiveNewStreak() {
        return (Number.isInteger(userSettings.new_streak) && userSettings.new_streak >= 1)
            ? userSettings.new_streak
            : DEFAULT_USER_SETTINGS.new_streak;
    }

    function getEffectiveDailyChallengeLimit() {
        return (Number.isInteger(userSettings.daily_challenge_limit) && userSettings.daily_challenge_limit >= 1)
            ? userSettings.daily_challenge_limit
            : DEFAULT_USER_SETTINGS.daily_challenge_limit;
    }

    function getEffectiveNewLimit() {
        return (Number.isInteger(userSettings.new_cards_limit) && userSettings.new_cards_limit >= 0)
            ? userSettings.new_cards_limit
            : DEFAULT_USER_SETTINGS.new_cards_limit;
    }

    function getEffectiveExploringMode() {
        return userSettings.exploring_mode === 'weighted' ? 'weighted' : 'top_dbs';
    }

    function getEffectiveExploringWeightedLimit() {
        return (Number.isInteger(userSettings.exploring_weighted_limit) && userSettings.exploring_weighted_limit >= 1)
            ? userSettings.exploring_weighted_limit
            : DEFAULT_USER_SETTINGS.exploring_weighted_limit;
    }

    function getEffectiveExploringDbCount() {
        return (Number.isInteger(userSettings.exploring_new_db_count) && userSettings.exploring_new_db_count >= 1)
            ? userSettings.exploring_new_db_count
            : DEFAULT_USER_SETTINGS.exploring_new_db_count;
    }

    function getEffectiveExploringCardsPerDb() {
        return (Number.isInteger(userSettings.exploring_new_cards_per_db) && userSettings.exploring_new_cards_per_db >= 1)
            ? userSettings.exploring_new_cards_per_db
            : DEFAULT_USER_SETTINGS.exploring_new_cards_per_db;
    }

    function getEffectiveExploringExcludedDecks() {
        return Array.isArray(userSettings.exploring_excluded_decks)
            ? [...new Set(userSettings.exploring_excluded_decks.filter(Boolean).map(String))]
            : [];
    }

    function isSpecialChallengeActive() {
        return isDailyChallengeActive || isExploringNewActive;
    }

    function estimateChunkSize(hardWordsLimit) {
        const newLimit = getEffectiveNewLimit();
        const reviewLimit = Math.max(0, (hardWordsLimit * 2) - newLimit);
        return hardWordsLimit + reviewLimit + newLimit;
    }

    function getLocalSettingsExtKey() {
        return currentUser ? `sfp_settings_ext_${currentUser.id}` : null;
    }

    function loadLocalSettingsExt() {
        const key = getLocalSettingsExtKey();
        if (!key) return {};
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return (parsed && typeof parsed === 'object') ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function saveLocalSettingsExt(settingsObj) {
        const key = getLocalSettingsExtKey();
        if (!key) return;
        try {
            localStorage.setItem(key, JSON.stringify({
                new_streak: settingsObj.new_streak,
                exploring_mode: settingsObj.exploring_mode,
                exploring_weighted_limit: settingsObj.exploring_weighted_limit,
                exploring_excluded_decks: settingsObj.exploring_excluded_decks
            }));
        } catch (e) {}
    }

    function isMissingColumnError(error) {
        if (!error) return false;
        const msg = String(error.message || '');
        return error.code === 'PGRST204' || error.code === '42703' || /column .* does not exist|schema cache/i.test(msg);
    }

    const BASE_SETTINGS_COLS = 'winning_streak, level_1_days, level_2_days, level_3_days, level_4_days, level_5_days, level_6_days, daily_challenge_limit, new_cards_limit, exploring_new_db_count, exploring_new_cards_per_db';
    const FULL_SETTINGS_COLS = `${BASE_SETTINGS_COLS}, new_streak, exploring_mode, exploring_weighted_limit, exploring_excluded_decks`;

    async function fetchUserSettings() {
        if (!currentUser) {
            userSettings = { ...DEFAULT_USER_SETTINGS };
            return;
        }
        try {
            let { data, error } = await supabase
                .from('user_settings')
                .select(FULL_SETTINGS_COLS)
                .eq('user_id', currentUser.id)
                .maybeSingle();

            let usedFallback = false;
            if (error && isMissingColumnError(error)) {
                usedFallback = true;
                const retry = await supabase
                    .from('user_settings')
                    .select(BASE_SETTINGS_COLS)
                    .eq('user_id', currentUser.id)
                    .maybeSingle();
                data = retry.data;
                error = retry.error;
            }

            if (error) throw error;

            const extLocal = loadLocalSettingsExt();
            const extSource = usedFallback ? extLocal : (data || extLocal);

            if (data || Object.keys(extLocal).length > 0) {
                const src = data || {};
                const rawExcluded = extSource?.exploring_excluded_decks;
                const excludedList = Array.isArray(rawExcluded)
                    ? [...new Set(rawExcluded.filter(Boolean).map(String))]
                    : (Array.isArray(extLocal.exploring_excluded_decks) ? extLocal.exploring_excluded_decks : []);

                userSettings = {
                    winning_streak: Number.isInteger(src.winning_streak) ? src.winning_streak : DEFAULT_USER_SETTINGS.winning_streak,
                    new_streak: (Number.isInteger(extSource?.new_streak) && extSource.new_streak >= 1)
                        ? extSource.new_streak
                        : ((Number.isInteger(extLocal.new_streak) && extLocal.new_streak >= 1) ? extLocal.new_streak : DEFAULT_USER_SETTINGS.new_streak),
                    level_1_days: Number.isInteger(src.level_1_days) ? src.level_1_days : DEFAULT_USER_SETTINGS.level_1_days,
                    level_2_days: Number.isInteger(src.level_2_days) ? src.level_2_days : DEFAULT_USER_SETTINGS.level_2_days,
                    level_3_days: Number.isInteger(src.level_3_days) ? src.level_3_days : DEFAULT_USER_SETTINGS.level_3_days,
                    level_4_days: Number.isInteger(src.level_4_days) ? src.level_4_days : DEFAULT_USER_SETTINGS.level_4_days,
                    level_5_days: Number.isInteger(src.level_5_days) ? src.level_5_days : DEFAULT_USER_SETTINGS.level_5_days,
                    level_6_days: Number.isInteger(src.level_6_days) ? src.level_6_days : DEFAULT_USER_SETTINGS.level_6_days,
                    daily_challenge_limit: (Number.isInteger(src.daily_challenge_limit) && src.daily_challenge_limit >= 1)
                        ? src.daily_challenge_limit
                        : DEFAULT_USER_SETTINGS.daily_challenge_limit,
                    new_cards_limit: (Number.isInteger(src.new_cards_limit) && src.new_cards_limit >= 0)
                        ? src.new_cards_limit
                        : DEFAULT_USER_SETTINGS.new_cards_limit,
                    exploring_new_db_count: (Number.isInteger(src.exploring_new_db_count) && src.exploring_new_db_count >= 1)
                        ? src.exploring_new_db_count
                        : DEFAULT_USER_SETTINGS.exploring_new_db_count,
                    exploring_new_cards_per_db: (Number.isInteger(src.exploring_new_cards_per_db) && src.exploring_new_cards_per_db >= 1)
                        ? src.exploring_new_cards_per_db
                        : DEFAULT_USER_SETTINGS.exploring_new_cards_per_db,
                    exploring_mode: (extSource?.exploring_mode === 'weighted' || (usedFallback && extLocal.exploring_mode === 'weighted'))
                        ? 'weighted'
                        : 'top_dbs',
                    exploring_weighted_limit: (Number.isInteger(extSource?.exploring_weighted_limit) && extSource.exploring_weighted_limit >= 1)
                        ? extSource.exploring_weighted_limit
                        : ((Number.isInteger(extLocal.exploring_weighted_limit) && extLocal.exploring_weighted_limit >= 1)
                            ? extLocal.exploring_weighted_limit
                            : DEFAULT_USER_SETTINGS.exploring_weighted_limit),
                    exploring_excluded_decks: excludedList
                };
            } else {
                userSettings = { ...DEFAULT_USER_SETTINGS };
            }
        } catch (err) {
            console.error('Failed to load user settings from Supabase:', err);
            userSettings = { ...DEFAULT_USER_SETTINGS };
            showToast(`Failed to load settings: ${err.message}`, 'error');
        }
    }

    let currentSettingsPage = 'srs';
    let draftExploringMode = 'top_dbs';
    let draftTheme = 'light';
    let themeBeforeSettingsAppearance = 'light';

    const SETTINGS_PAGE_META = {
        srs: { title: 'Study & SRS', el: settingsViewSrs },
        practice: { title: 'Practice & Exploration', el: settingsViewPractice },
        appearance: { title: 'Appearance', el: settingsViewAppearance }
    };

    function updateSettingsHubSummaries() {
        if (hubSummarySrs) {
            hubSummarySrs.textContent = `Win: ${getEffectiveWinningStreak()} • New: ${getEffectiveNewStreak()}`;
        }
        if (hubSummaryPractice) {
            const excludedLen = getEffectiveExploringExcludedDecks().length;
            const exclText = excludedLen > 0 ? ` • ${excludedLen} excl` : '';
            const expSummary = getEffectiveExploringMode() === 'weighted'
                ? `W:${getEffectiveExploringWeightedLimit()}`
                : `${getEffectiveExploringDbCount()}x${getEffectiveExploringCardsPerDb()}`;
            hubSummaryPractice.textContent = `Daily: ${getEffectiveDailyChallengeLimit()} • ${expSummary}${exclText}`;
        }
        if (hubSummaryAppearance) {
            const activeTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'Dark Mode' : 'Light Mode';
            hubSummaryAppearance.textContent = activeTheme;
        }
    }

    function setDraftExploringMode(mode) {
        draftExploringMode = (mode === 'weighted') ? 'weighted' : 'top_dbs';
        const isWeighted = (draftExploringMode === 'weighted');

        if (choiceExploringWeighted) {
            choiceExploringWeighted.classList.toggle('selected', isWeighted);
            choiceExploringWeighted.setAttribute('aria-checked', String(isWeighted));
        }
        if (choiceExploringTopDbs) {
            choiceExploringTopDbs.classList.toggle('selected', !isWeighted);
            choiceExploringTopDbs.setAttribute('aria-checked', String(!isWeighted));
        }
        if (exploringWeightedFields) exploringWeightedFields.style.display = isWeighted ? 'block' : 'none';
        if (exploringTopDbsFields) exploringTopDbsFields.style.display = isWeighted ? 'none' : 'block';
    }

    function setExcludeDropdownOpen(isOpen) {
        if (!settingsExcludeDbList || !settingsExcludeDropdownBtn) return;
        settingsExcludeDbList.classList.toggle('open', !!isOpen);
        settingsExcludeDropdownBtn.setAttribute('aria-expanded', String(!!isOpen));
    }

    function updateExcludeCountLabel() {
        if (!settingsExcludeDbList || !settingsExcludeCount) return;
        const checkedBoxes = Array.from(settingsExcludeDbList.querySelectorAll('input[type="checkbox"]:checked'));
        const names = checkedBoxes.map(chk => chk.dataset.name || chk.value);
        if (names.length === 0) {
            settingsExcludeCount.textContent = 'None excluded';
            if (settingsExcludeDropdownBtn) settingsExcludeDropdownBtn.title = 'Click to exclude databases';
        } else if (names.length === 1) {
            settingsExcludeCount.textContent = names[0];
            if (settingsExcludeDropdownBtn) settingsExcludeDropdownBtn.title = names[0];
        } else {
            settingsExcludeCount.textContent = `${names.length} excluded`;
            if (settingsExcludeDropdownBtn) settingsExcludeDropdownBtn.title = names.join(', ');
        }
    }

    function renderSettingsExcludeList() {
        if (!settingsExcludeDbList) return;
        settingsExcludeDbList.innerHTML = '';
        const excludedSet = new Set(getEffectiveExploringExcludedDecks());

        if (availableDecks.length === 0) {
            settingsExcludeDbList.innerHTML = '<div style="grid-column:1/-1; font-size:0.78rem; color:var(--text-secondary); padding:4px;">No databases available yet.</div>';
            updateExcludeCountLabel();
            return;
        }

        const orderedDecks = [...availableDecks].sort((a, b) => String(a.name).localeCompare(String(b.name)));
        orderedDecks.forEach(deck => {
            const label = document.createElement('label');
            label.className = 'settings-exclude-item';
            label.title = deck.name;

            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.value = deck.id;
            chk.dataset.name = deck.name;
            chk.checked = excludedSet.has(deck.id);
            chk.addEventListener('change', updateExcludeCountLabel);

            const nameSpan = document.createElement('span');
            nameSpan.className = 'settings-exclude-name';
            nameSpan.textContent = deck.name;

            label.appendChild(chk);
            label.appendChild(nameSpan);
            settingsExcludeDbList.appendChild(label);
        });
        updateExcludeCountLabel();
    }

    function setDraftTheme(theme, preview = false) {
        draftTheme = (theme === 'dark') ? 'dark' : 'light';
        const isDark = (draftTheme === 'dark');
        if (choiceThemeLight) {
            choiceThemeLight.classList.toggle('selected', !isDark);
            choiceThemeLight.setAttribute('aria-checked', String(!isDark));
        }
        if (choiceThemeDark) {
            choiceThemeDark.classList.toggle('selected', isDark);
            choiceThemeDark.setAttribute('aria-checked', String(isDark));
        }
        if (preview && typeof window.applyAppTheme === 'function') {
            window.applyAppTheme(draftTheme);
        }
    }

    function populateSettingsInputs() {
        settingsWinningStreak.value = getEffectiveWinningStreak();
        settingsNewStreak.value = getEffectiveNewStreak();
        settingsDailyChallengeLimit.value = getEffectiveDailyChallengeLimit();
        settingsNewCardsLimit.value = getEffectiveNewLimit();
        settingsExploringDbCount.value = getEffectiveExploringDbCount();
        settingsExploringCardsPerDb.value = getEffectiveExploringCardsPerDb();
        settingsExploringWeightedLimit.value = getEffectiveExploringWeightedLimit();
        setDraftExploringMode(getEffectiveExploringMode());
        renderSettingsExcludeList();
        const currTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        themeBeforeSettingsAppearance = currTheme;
        setDraftTheme(currTheme, false);
        settingsLevelInputs[1].value = userSettings.level_1_days;
        settingsLevelInputs[2].value = userSettings.level_2_days;
        settingsLevelInputs[3].value = userSettings.level_3_days;
        settingsLevelInputs[4].value = userSettings.level_4_days;
        settingsLevelInputs[5].value = userSettings.level_5_days;
        settingsLevelInputs[6].value = userSettings.level_6_days;
        updateSettingsHubSummaries();
    }

    function applySettingsSearchFilter(queryText) {
        const q = String(queryText || '').trim().toLowerCase();
        const pageEntries = Object.entries(SETTINGS_PAGE_META);

        if (!q) {
            pageEntries.forEach(([key, entry]) => {
                if (!entry.el) return;
                entry.el.classList.toggle('active', key === currentSettingsPage);
                entry.el.querySelectorAll('.settings-group-heading, .settings-card-group, .settings-row, .settings-pair-cell, .settings-choice-card').forEach(node => {
                    node.style.display = '';
                });
            });
            setDraftExploringMode(draftExploringMode);
            const activeMeta = SETTINGS_PAGE_META[currentSettingsPage] || SETTINGS_PAGE_META.srs;
            if (settingsModalTitle) settingsModalTitle.textContent = activeMeta.title;
            return;
        }

        if (settingsModalTitle) settingsModalTitle.textContent = 'Search Results';

        pageEntries.forEach(([, entry]) => {
            if (!entry.el) return;
            let pageHasMatch = false;
            const groups = Array.from(entry.el.querySelectorAll('.settings-card-group'));
            groups.forEach(group => {
                const groupTerms = String(group.dataset.searchTerms || '').toLowerCase();
                const rows = Array.from(group.querySelectorAll('.settings-row, .settings-pair-cell, .settings-choice-card'));
                let groupHasMatch = false;
                if (rows.length > 0 && groupTerms && groupTerms.includes(q)) {
                    groupHasMatch = true;
                    rows.forEach(r => { r.style.display = ''; });
                } else {
                    rows.forEach(r => {
                        const rowText = (r.textContent + ' ' + (r.dataset.searchTerms || '')).toLowerCase();
                        const matched = rowText.includes(q) || groupTerms.includes(q);
                        r.style.display = matched ? '' : 'none';
                        if (matched) groupHasMatch = true;
                    });
                }
                const heading = group.previousElementSibling;
                if (heading && heading.classList.contains('settings-group-heading')) {
                    heading.style.display = groupHasMatch ? '' : 'none';
                }
                group.style.display = groupHasMatch ? '' : 'none';
                if (groupHasMatch) pageHasMatch = true;
            });
            entry.el.classList.toggle('active', pageHasMatch);
        });
    }

    function navigateSettingsPage(pageKey) {
        const key = (pageKey in SETTINGS_PAGE_META) ? pageKey : 'srs';
        const meta = SETTINGS_PAGE_META[key];
        currentSettingsPage = key;
        setExcludeDropdownOpen(false);

        if (settingsSearchInput && settingsSearchInput.value.trim()) {
            settingsSearchInput.value = '';
            applySettingsSearchFilter('');
        }

        settingsNavItems.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.settingsNav === key);
        });
        Object.entries(SETTINGS_PAGE_META).forEach(([k, entry]) => {
            if (entry.el) entry.el.classList.toggle('active', k === key);
        });

        if (settingsModalTitle) settingsModalTitle.textContent = meta.title;
        settingsStatus.textContent = '';
    }

    async function openSettingsModal() {
        if (!currentUser) return;
        if (settingsSearchInput) settingsSearchInput.value = '';
        navigateSettingsPage('srs');
        settingsStatus.textContent = 'Syncing settings from cloud...';
        settingsStatus.style.color = 'var(--text-secondary)';
        populateSettingsInputs();
        settingsModal.style.display = 'flex';
        btnSettingsSave.disabled = true;

        await fetchUserSettings();
        populateSettingsInputs();
        settingsStatus.textContent = '';
        btnSettingsSave.disabled = false;
    }

    function closeSettingsModal(revertAppearance = true) {
        setExcludeDropdownOpen(false);
        if (revertAppearance && draftTheme !== themeBeforeSettingsAppearance) {
            if (typeof window.applyAppTheme === 'function') {
                window.applyAppTheme(themeBeforeSettingsAppearance);
            }
        }
        settingsModal.style.display = 'none';
    }

    if (settingsExcludeDropdownBtn) {
        settingsExcludeDropdownBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = settingsExcludeDbList && settingsExcludeDbList.classList.contains('open');
            setExcludeDropdownOpen(!isOpen);
        });
    }
    if (settingsModal) {
        settingsModal.addEventListener('click', (e) => {
            if (!e.target.closest('.settings-exclude-card')) {
                setExcludeDropdownOpen(false);
            }
        });
    }

    menuSettingsBtn.addEventListener('click', () => {
        closeCornerMenu();
        openSettingsModal();
    });
    settingsNavItems.forEach(navBtn => {
        navBtn.addEventListener('click', () => {
            navigateSettingsPage(navBtn.dataset.settingsNav);
        });
    });
    if (settingsSearchInput) {
        settingsSearchInput.addEventListener('input', () => {
            applySettingsSearchFilter(settingsSearchInput.value);
        });
    }
    btnSettingsCancel.addEventListener('click', () => closeSettingsModal(true));
    btnSettingsClose.addEventListener('click', () => closeSettingsModal(true));

    [choiceExploringWeighted, choiceExploringTopDbs].forEach(el => {
        if (!el) return;
        const modeVal = el === choiceExploringWeighted ? 'weighted' : 'top_dbs';
        el.addEventListener('click', () => setDraftExploringMode(modeVal));
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setDraftExploringMode(modeVal);
            }
        });
    });

    [choiceThemeLight, choiceThemeDark].forEach(el => {
        if (!el) return;
        const tVal = el === choiceThemeDark ? 'dark' : 'light';
        el.addEventListener('click', () => setDraftTheme(tVal, true));
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setDraftTheme(tVal, true);
            }
        });
    });

    async function saveMergedUserSettings(partialUpdates) {
        const merged = {
            ...userSettings,
            ...partialUpdates
        };
        saveLocalSettingsExt(merged);

        const basePayload = {
            user_id: currentUser.id,
            winning_streak: merged.winning_streak,
            level_1_days: merged.level_1_days,
            level_2_days: merged.level_2_days,
            level_3_days: merged.level_3_days,
            level_4_days: merged.level_4_days,
            level_5_days: merged.level_5_days,
            level_6_days: merged.level_6_days,
            daily_challenge_limit: merged.daily_challenge_limit,
            new_cards_limit: merged.new_cards_limit,
            exploring_new_db_count: merged.exploring_new_db_count,
            exploring_new_cards_per_db: merged.exploring_new_cards_per_db,
            updated_at: new Date().toISOString()
        };
        const fullPayload = {
            ...basePayload,
            new_streak: merged.new_streak,
            exploring_mode: merged.exploring_mode,
            exploring_weighted_limit: merged.exploring_weighted_limit,
            exploring_excluded_decks: merged.exploring_excluded_decks
        };

        let { error } = await supabase
            .from('user_settings')
            .upsert(fullPayload, { onConflict: 'user_id' });

        if (error && isMissingColumnError(error)) {
            const retry = await supabase
                .from('user_settings')
                .upsert(basePayload, { onConflict: 'user_id' });
            error = retry.error;
        }
        if (error) throw error;

        userSettings = merged;
    }

    btnSettingsSave.addEventListener('click', async () => {
        if (!currentUser) return;

        // Validate and collect ALL sections so edits made across multiple tabs always save completely
        const winningStreak = parseInt(settingsWinningStreak.value, 10);
        const newStreak = parseInt(settingsNewStreak.value, 10);
        const l1 = parseInt(settingsLevelInputs[1].value, 10);
        const l2 = parseInt(settingsLevelInputs[2].value, 10);
        const l3 = parseInt(settingsLevelInputs[3].value, 10);
        const l4 = parseInt(settingsLevelInputs[4].value, 10);
        const l5 = parseInt(settingsLevelInputs[5].value, 10);
        const l6 = parseInt(settingsLevelInputs[6].value, 10);

        if (Number.isNaN(winningStreak) || winningStreak < 1 || winningStreak > 10) {
            navigateSettingsPage('srs');
            settingsStatus.textContent = 'Winning Streak must be between 1 and 10.';
            settingsStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }
        if (Number.isNaN(newStreak) || newStreak < 1 || newStreak > 10) {
            navigateSettingsPage('srs');
            settingsStatus.textContent = 'New Streak must be between 1 and 10.';
            settingsStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }
        if ([l1, l2, l3, l4, l5, l6].some(v => Number.isNaN(v) || v < 0)) {
            navigateSettingsPage('srs');
            settingsStatus.textContent = 'All level day intervals must be 0 or greater.';
            settingsStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }

        const dailyChallengeLimit = parseInt(settingsDailyChallengeLimit.value, 10);
        const newCardsLimit = parseInt(settingsNewCardsLimit.value, 10);
        if (Number.isNaN(dailyChallengeLimit) || dailyChallengeLimit < 1 || dailyChallengeLimit > 500) {
            navigateSettingsPage('practice');
            settingsStatus.textContent = 'Daily Challenge Limit must be between 1 and 500.';
            settingsStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }
        if (Number.isNaN(newCardsLimit) || newCardsLimit < 0 || newCardsLimit > 200) {
            navigateSettingsPage('practice');
            settingsStatus.textContent = 'New Cards Limit must be between 0 and 200.';
            settingsStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }

        const nextMode = draftExploringMode;
        const weightedLimit = parseInt(settingsExploringWeightedLimit.value, 10);
        const exploringDbCount = parseInt(settingsExploringDbCount.value, 10);
        const exploringCardsPerDb = parseInt(settingsExploringCardsPerDb.value, 10);
        const excludedIds = settingsExcludeDbList
            ? Array.from(settingsExcludeDbList.querySelectorAll('input[type="checkbox"]:checked')).map(c => c.value).sort()
            : [];

        if (nextMode === 'weighted' && (Number.isNaN(weightedLimit) || weightedLimit < 1 || weightedLimit > 500)) {
            navigateSettingsPage('practice');
            settingsStatus.textContent = 'Total Cards Limit must be between 1 and 500.';
            settingsStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }
        if (nextMode === 'top_dbs' && (Number.isNaN(exploringDbCount) || exploringDbCount < 1 || exploringDbCount > 50)) {
            navigateSettingsPage('practice');
            settingsStatus.textContent = 'Top DBs must be between 1 and 50.';
            settingsStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }
        if (nextMode === 'top_dbs' && (Number.isNaN(exploringCardsPerDb) || exploringCardsPerDb < 1 || exploringCardsPerDb > 100)) {
            navigateSettingsPage('practice');
            settingsStatus.textContent = 'Cards / DB must be between 1 and 100.';
            settingsStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }

        const prevDailyLimit = getEffectiveDailyChallengeLimit();
        const prevNewLimit = getEffectiveNewLimit();
        const prevMode = getEffectiveExploringMode();
        const prevWeightedLimit = getEffectiveExploringWeightedLimit();
        const prevDbCount = getEffectiveExploringDbCount();
        const prevCardsPerDb = getEffectiveExploringCardsPerDb();
        const prevExcluded = [...getEffectiveExploringExcludedDecks()].sort();

        const safeWeighted = (!Number.isNaN(weightedLimit) && weightedLimit >= 1 && weightedLimit <= 500) ? weightedLimit : prevWeightedLimit;
        const safeDbCount = (!Number.isNaN(exploringDbCount) && exploringDbCount >= 1 && exploringDbCount <= 50) ? exploringDbCount : prevDbCount;
        const safeCardsPerDb = (!Number.isNaN(exploringCardsPerDb) && exploringCardsPerDb >= 1 && exploringCardsPerDb <= 100) ? exploringCardsPerDb : prevCardsPerDb;

        const excludedChanged = (JSON.stringify(excludedIds) !== JSON.stringify(prevExcluded));
        const dailyLimitChanged = (dailyChallengeLimit !== prevDailyLimit) || excludedChanged;
        const newLimitChanged = (newCardsLimit !== prevNewLimit);
        const exploringChanged = (nextMode !== prevMode)
            || (nextMode === 'weighted' && safeWeighted !== prevWeightedLimit)
            || (nextMode === 'top_dbs' && (safeDbCount !== prevDbCount || safeCardsPerDb !== prevCardsPerDb))
            || excludedChanged;

        const fullUpdates = {
            winning_streak: winningStreak,
            new_streak: newStreak,
            level_1_days: l1,
            level_2_days: l2,
            level_3_days: l3,
            level_4_days: l4,
            level_5_days: l5,
            level_6_days: l6,
            daily_challenge_limit: dailyChallengeLimit,
            new_cards_limit: newCardsLimit,
            exploring_mode: nextMode,
            exploring_weighted_limit: safeWeighted,
            exploring_new_db_count: safeDbCount,
            exploring_new_cards_per_db: safeCardsPerDb,
            exploring_excluded_decks: excludedIds
        };

        btnSettingsSave.disabled = true;
        settingsStatus.textContent = 'Saving all settings...';
        settingsStatus.style.color = 'var(--msg-info-text)';

        try {
            await saveMergedUserSettings(fullUpdates);

            if (typeof window.applyAppTheme === 'function') {
                window.applyAppTheme(draftTheme);
            }
            themeBeforeSettingsAppearance = draftTheme;

            const regenLabels = [];
            if (dailyLimitChanged) {
                settingsStatus.textContent = `Regenerating ${userSettings.daily_challenge_limit} Daily Challenge cards...`;
                await regenerateDailyChallengeForToday(userSettings.daily_challenge_limit);
                regenLabels.push('Daily Challenge');
            }
            if (exploringChanged) {
                settingsStatus.textContent = 'Regenerating Exploring New deck...';
                await regenerateExploringNewForToday(
                    userSettings.exploring_new_db_count,
                    userSettings.exploring_new_cards_per_db
                );
                regenLabels.push('Exploring New');
            }
            if (!dailyLimitChanged && !exploringChanged && (newLimitChanged || excludedChanged)) {
                renderDeckList();
            } else if (excludedChanged) {
                renderDeckList();
            }

            updateSettingsHubSummaries();
            closeSettingsModal(false);
            showToast(
                regenLabels.length > 0
                    ? `All settings saved & ${regenLabels.join(' + ')} regenerated.`
                    : 'All settings saved.',
                'success'
            );
            if (playerPage.style.display === 'block') {
                drawFlashcard();
                setCloudStatus(`Settings updated (Winning: ${getEffectiveWinningStreak()}, New: ${getEffectiveNewStreak()}).`, 'success-message');
            }
        } catch (err) {
            settingsStatus.textContent = `Save failed: ${err.message}`;
            settingsStatus.style.color = 'var(--btn-fail-bg)';
        } finally {
            btnSettingsSave.disabled = false;
        }
    });

    // Personal Database Creation Modal
    function openPersonalDbModal() {
        createDbFeedback.textContent = '';
        personalDbModal.style.display = 'flex';
        createDbName.focus();
    }

    function closePersonalDbModal() {
        personalDbModal.style.display = 'none';
    }

    menuCreateDbBtn.addEventListener('click', () => {
        closeCornerMenu();
        openPersonalDbModal();
    });
    btnCreateDbCancel.addEventListener('click', closePersonalDbModal);
    btnCreateDbClose.addEventListener('click', closePersonalDbModal);

    // Data Observation Logic
    async function fetchAllUserFlashcardsPaginated(selectColumns = 'deck_key,level,score,next_review') {
        const allRows = [];
        const pageSize = 1000;
        let offset = 0;
        let hasMore = true;

        while (hasMore) {
            const { data, error } = await supabase
                .from('user_flashcards')
                .select(selectColumns)
                .eq('user_id', currentUser.id)
                .order('id', { ascending: true })
                .range(offset, offset + pageSize - 1);

            if (error) throw error;
            if (data && data.length > 0) {
                allRows.push(...data);
                offset += pageSize;
                if (data.length < pageSize) hasMore = false;
            } else {
                hasMore = false;
            }
        }
        return allRows;
    }

    async function fetchAllObservationLogsPaginated() {
        const logs = [];
        const pageSize = 1000;
        let offset = 0;
        let hasMore = true;

        while (hasMore) {
            const { data, error } = await supabase
                .from('daily_observation_logs')
                .select('log_date,main_count,due_count,due_old_count,passed_count')
                .eq('user_id', currentUser.id)
                .order('log_date', { ascending: true })
                .range(offset, offset + pageSize - 1);

            if (error) throw error;
            if (data && data.length > 0) {
                logs.push(...data);
                offset += pageSize;
                if (data.length < pageSize) hasMore = false;
            } else {
                hasMore = false;
            }
        }
        return logs;
    }

    function enqueueObservationWork(workFn) {
        const run = observationSyncChain.then(() => workFn());
        observationSyncChain = run.catch(() => {});
        return run;
    }

    async function computeObservationSnapshotCore() {
        if (!currentUser) {
            return { deckSummaries: [], totalMain: 0, totalDue: 0, totalDueOld: 0, passedCount: 0, todayStr: getLocalDate() };
        }

        const { data: userDecks, error: deckErr } = await supabase
            .from('user_decks')
            .select('deck_key, deck_name')
            .eq('user_id', currentUser.id)
            .order('deck_name', { ascending: true });

        if (deckErr) throw deckErr;

        const allCards = await fetchAllUserFlashcardsPaginated('deck_key,level,score,next_review');
        const todayStr = getLocalDate();

        const summaryMap = new Map();
        (userDecks || []).forEach(d => {
            summaryMap.set(d.deck_key, {
                deck_key: d.deck_key,
                deck_name: d.deck_name,
                total: 0,
                dueNew: 0,
                dueOld: 0
            });
        });

        let totalMain = 0;
        let totalDue = 0;
        let totalDueOld = 0;

        allCards.forEach(card => {
            if (!summaryMap.has(card.deck_key)) {
                summaryMap.set(card.deck_key, {
                    deck_key: card.deck_key,
                    deck_name: card.deck_key,
                    total: 0,
                    dueNew: 0,
                    dueOld: 0
                });
            }
            const stat = summaryMap.get(card.deck_key);
            stat.total += 1;
            totalMain += 1;

            if ((card.next_review || todayStr) <= todayStr) {
                totalDue += 1;
                if (Number(card.level) === 0 && Number(card.score) === 0) {
                    stat.dueNew += 1;
                } else {
                    stat.dueOld += 1;
                    totalDueOld += 1;
                }
            }
        });

        const { data: existingLog, error: existingErr } = await supabase
            .from('daily_observation_logs')
            .select('passed_count')
            .eq('user_id', currentUser.id)
            .eq('log_date', todayStr)
            .maybeSingle();

        if (existingErr) throw existingErr;

        const passedCount = Number(existingLog?.passed_count) || 0;

        const { error: upsertErr } = await supabase
            .from('daily_observation_logs')
            .upsert({
                user_id: currentUser.id,
                log_date: todayStr,
                main_count: totalMain,
                due_count: totalDue,
                due_old_count: totalDueOld,
                passed_count: passedCount,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id,log_date' });

        if (upsertErr) throw upsertErr;

        observationState = {
            date: todayStr,
            mainCount: totalMain,
            dueCount: totalDue,
            dueOldCount: totalDueOld,
            passedCount
        };

        const deckSummaries = Array.from(summaryMap.values()).sort((a, b) =>
            (Number(b.dueOld) - Number(a.dueOld)) ||
            (Number(b.dueNew) - Number(a.dueNew)) ||
            (Number(b.total) - Number(a.total)) ||
            String(a.deck_name || '').localeCompare(String(b.deck_name || ''))
        );

        return {
            deckSummaries,
            totalMain,
            totalDue,
            totalDueOld,
            passedCount,
            todayStr
        };
    }

    async function computeObservationSnapshotAndDecks() {
        return enqueueObservationWork(() => computeObservationSnapshotCore());
    }

    async function pushObservationRowDirect(passedDeltaOnRollover = 0) {
        return enqueueObservationWork(async () => {
            if (!currentUser) return;
            const todayStr = getLocalDate();

            if (!observationState || observationState.date !== todayStr) {
                if (pendingSaves.length > 0) {
                    await Promise.allSettled(pendingSaves);
                }
                await computeObservationSnapshotCore();
                if (passedDeltaOnRollover > 0 && observationState && observationState.date === todayStr) {
                    observationState.passedCount += passedDeltaOnRollover;
                } else {
                    return;
                }
            }

            const { error } = await supabase
                .from('daily_observation_logs')
                .upsert({
                    user_id: currentUser.id,
                    log_date: observationState.date,
                    main_count: observationState.mainCount,
                    due_count: observationState.dueCount,
                    due_old_count: observationState.dueOldCount,
                    passed_count: observationState.passedCount,
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id,log_date' });

            if (error) throw error;
        }).catch(err => {
            console.warn('Direct observation upsert skipped:', err.message);
        });
    }

    async function syncTodayObservationSnapshotQuietly() {
        if (!currentUser) return;
        try {
            await computeObservationSnapshotAndDecks();
        } catch (err) {
            console.warn('Background observation snapshot sync skipped:', err.message);
        }
    }

    async function loadDataObservation() {
        if (!currentUser) return;

        obsStatus.style.display = 'none';
        btnObsRefresh.disabled = true;
        obsDeckSummaryBody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-secondary);">Loading...</td></tr>';
        obsDailyProgressBody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-secondary);">Loading...</td></tr>';

        try {
            const { deckSummaries, todayStr } = await computeObservationSnapshotAndDecks();
            const logs = await fetchAllObservationLogsPaginated();
            const todayDueOld = deckSummaries.reduce((acc, item) => acc + (Number(item.dueOld) || 0), 0);

            // Render Part A: Database-wise Summary
            obsDeckSummaryBody.innerHTML = '';
            if (deckSummaries.length === 0) {
                obsDeckSummaryBody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-secondary);">No databases found.</td></tr>';
            } else {
                let sumTotal = 0;
                let sumDueNew = 0;
                let sumDueOld = 0;

                const sortedSummaries = [...deckSummaries].sort((a, b) =>
                    (Number(b.dueOld) - Number(a.dueOld)) ||
                    (Number(b.dueNew) - Number(a.dueNew)) ||
                    (Number(b.total) - Number(a.total)) ||
                    String(a.deck_name || '').localeCompare(String(b.deck_name || ''))
                );

                sortedSummaries.forEach(item => {
                    sumTotal += item.total;
                    sumDueNew += item.dueNew;
                    sumDueOld += item.dueOld;

                    const fullName = String(item.deck_name || '');
                    const tr = document.createElement('tr');
                    const tdName = document.createElement('td');
                    tdName.className = 'obs-db-col';
                    tdName.textContent = fullName.length > 20 ? fullName.slice(0, 20) : fullName;
                    tdName.title = fullName;
                    tdName.style.fontWeight = '600';

                    const tdOld = document.createElement('td');
                    tdOld.className = 'num-col';
                    tdOld.textContent = item.dueOld;

                    const tdNew = document.createElement('td');
                    tdNew.className = 'num-col';
                    tdNew.textContent = item.dueNew;

                    const tdTotal = document.createElement('td');
                    tdTotal.className = 'num-col';
                    tdTotal.textContent = item.total;

                    tr.append(tdName, tdOld, tdNew, tdTotal);
                    obsDeckSummaryBody.appendChild(tr);
                });

                const totalTr = document.createElement('tr');
                totalTr.className = 'today-row';
                totalTr.innerHTML = `
                    <td class="obs-db-col">Total (${deckSummaries.length} ${deckSummaries.length === 1 ? 'DB' : 'DBs'})</td>
                    <td class="num-col">${sumDueOld}</td>
                    <td class="num-col">${sumDueNew}</td>
                    <td class="num-col">${sumTotal}</td>
                `;
                obsDeckSummaryBody.appendChild(totalTr);
            }

            // Render Part B: Daily Progress Table
            obsDailyProgressBody.innerHTML = '';
            if (logs.length === 0) {
                obsDailyProgressBody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-secondary);">No daily logs found.</td></tr>';
            } else {
                const computedLogs = logs.map(row => {
                    const main = Number(row.main_count) || 0;
                    const due = Number(row.due_count) || 0;
                    const dueOld = (row.due_old_count === null || row.due_old_count === undefined)
                        ? null
                        : (Number(row.due_old_count) || 0);
                    const passed = Number(row.passed_count) || 0;
                    const complete = main === 0 ? 0 : ((main - due) / main) * 100;
                    const todayPct = main === 0 ? 0 : (passed / main) * 100;
                    return {
                        log_date: row.log_date,
                        main,
                        due,
                        dueOld,
                        passed,
                        complete,
                        todayPct
                    };
                });

                const overallMean = computedLogs.reduce((acc, item) => acc + item.complete, 0) / computedLogs.length;

                const visibleStartIdx = Math.max(0, computedLogs.length - 5);
                for (let idx = visibleStartIdx; idx < computedLogs.length; idx++) {
                    const row = computedLogs[idx];
                    const tr = document.createElement('tr');
                    if (row.log_date === todayStr) {
                        tr.className = 'today-row';
                    }

                    const tdDue = document.createElement('td');
                    tdDue.className = 'num-col';
                    if (row.log_date === todayStr) {
                        tdDue.textContent = todayDueOld;
                    } else if (row.dueOld !== null) {
                        tdDue.textContent = row.dueOld;
                    } else {
                        tdDue.textContent = '-';
                        tdDue.classList.add('val-neutral');
                    }

                    const tdComplete = document.createElement('td');
                    tdComplete.className = 'num-col';
                    tdComplete.textContent = `${row.complete.toFixed(2)}%`;

                    const tdToday = document.createElement('td');
                    tdToday.className = 'num-col';
                    tdToday.textContent = `${row.todayPct.toFixed(2)}%`;

                    const tdGrowth = document.createElement('td');
                    tdGrowth.className = 'num-col';
                    if (idx === 0) {
                        tdGrowth.textContent = '-';
                        tdGrowth.classList.add('val-neutral');
                    } else {
                        const growth = row.complete - computedLogs[idx - 1].complete;
                        tdGrowth.textContent = formatSignedPercent(growth);
                        if (Math.abs(growth) >= 0.0005) {
                            tdGrowth.classList.add(growth > 0 ? 'val-pos' : 'val-neg');
                        } else {
                            tdGrowth.classList.add('val-neutral');
                        }
                    }

                    const tdStaticDev = document.createElement('td');
                    tdStaticDev.className = 'num-col';
                    const staticDev = row.complete - overallMean;
                    tdStaticDev.textContent = formatSignedPercent(staticDev);
                    if (Math.abs(staticDev) >= 0.0005) {
                        tdStaticDev.classList.add(staticDev > 0 ? 'val-pos' : 'val-neg');
                    } else {
                        tdStaticDev.classList.add('val-neutral');
                    }

                    tr.append(tdDue, tdComplete, tdToday, tdGrowth, tdStaticDev);
                    obsDailyProgressBody.appendChild(tr);
                }
            }
        } catch (err) {
            obsStatus.textContent = `Failed to load data observation: ${err.message}`;
            obsStatus.className = 'error-message';
            obsStatus.style.display = 'block';
            obsDeckSummaryBody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--btn-fail-bg);">Load failed</td></tr>';
            obsDailyProgressBody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--btn-fail-bg);">Load failed</td></tr>';
        } finally {
            btnObsRefresh.disabled = false;
        }
    }

    function openObservationModal() {
        observationModal.style.display = 'flex';
        loadDataObservation();
    }

    function closeObservationModal() {
        observationModal.style.display = 'none';
    }

    menuObservationBtn.addEventListener('click', () => {
        closeCornerMenu();
        openObservationModal();
    });
    btnObsRefresh.addEventListener('click', loadDataObservation);
    btnObsClose.addEventListener('click', closeObservationModal);
    btnObsCloseTop.addEventListener('click', closeObservationModal);

    function cardToCloudRow(card) {
        return {
            id: card.id || crypto.randomUUID(),
            user_id: currentUser.id,
            deck_key: card.deck_key,
            question: card.question,
            answer: card.answer,
            level: Number(card.level) || 0,
            score: Number(card.score) || 0,
            next_review: card.next_review || getLocalDate(),
            pass_streak: Number(card.pass_streak) || 0,
            new_consecutive: Number(card.new_consecutive) || 0
        };
    }

    async function fetchUserDecks() {
        if (!currentUser) return;
        try {
            const { data: userDecks, error: userError } = await supabase
                .from('user_decks')
                .select('deck_key, deck_name')
                .eq('user_id', currentUser.id);
            if (userError) throw userError;

            const unimportedBuiltIns = availableDecks.filter(d => d.file !== 'personal');
            const allUserCards = await fetchAllUserFlashcardsPaginated('deck_key,next_review');
            const todayStr = getLocalDate();

            const nextStatsMap = new Map();
            (userDecks || []).forEach(ud => {
                nextStatsMap.set(ud.deck_key, { total: 0, due: 0 });
            });

            allUserCards.forEach(card => {
                if (!nextStatsMap.has(card.deck_key)) {
                    nextStatsMap.set(card.deck_key, { total: 0, due: 0 });
                }
                const stat = nextStatsMap.get(card.deck_key);
                stat.total += 1;
                if ((card.next_review || todayStr) <= todayStr) {
                    stat.due += 1;
                }
            });

            deckStatsMap = nextStatsMap;
            availableDecks = [];
            const seenKeys = new Set();

            (userDecks || []).forEach(ud => {
                availableDecks.push({
                    id: ud.deck_key,
                    name: ud.deck_name,
                    file: 'personal',
                    isCustom: ud.deck_key.startsWith('custom:')
                });
                seenKeys.add(ud.deck_key);
            });

            unimportedBuiltIns.forEach(bd => {
                if (!seenKeys.has(bd.id)) {
                    availableDecks.push(bd);
                    seenKeys.add(bd.id);
                }
            });

            await Promise.all([
                fetchDailyChallengeState(),
                fetchExploringNewState()
            ]);
            renderDeckList();
            if (manageDecksModal.style.display === 'flex') {
                populateManageDeckSelect(manageDeckSelect.value);
            }
        } catch (error) {
            deckListContainer.innerHTML = `<p style="color:var(--btn-fail-bg); font-size:0.9rem;">Failed to load your databases: ${error.message}</p>`;
        }
    }

    function updateManageDeckState() {
        const selectedId = manageDeckSelect.value;
        const deck = availableDecks.find(d => d.id === selectedId);
        if (!deck) {
            manageDeckInfo.textContent = 'No database available. Create one or browse built-in databases.';
            btnManageBulkEdit.disabled = true;
            btnManageRename.disabled = true;
            btnManageDelete.disabled = true;
            return;
        }

        const stat = deckStatsMap.get(deck.id);
        const typeLabel = deck.isCustom ? 'Personal database' : 'Built-in database';
        const statsLabel = stat
            ? `${stat.total} total cards, ${stat.due} due today`
            : 'Not imported yet (will import when edited or started)';
        const ruleHint = deck.isCustom ? '' : ' — Rename and Delete apply to personal databases only.';

        manageDeckInfo.textContent = `${typeLabel} • ${statsLabel}${ruleHint}`;
        btnManageBulkEdit.disabled = false;
        btnManageRename.disabled = !deck.isCustom;
        btnManageDelete.disabled = !deck.isCustom;
    }

    function populateManageDeckSelect(preserveId = null) {
        manageDeckSelect.innerHTML = '';
        if (availableDecks.length === 0) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = 'No databases available';
            manageDeckSelect.appendChild(opt);
            updateManageDeckState();
            return;
        }

        availableDecks.forEach(deck => {
            const opt = document.createElement('option');
            opt.value = deck.id;
            opt.textContent = `${deck.name} (${deck.isCustom ? 'Personal' : 'Built-in'})`;
            manageDeckSelect.appendChild(opt);
        });

        if (preserveId && availableDecks.some(d => d.id === preserveId)) {
            manageDeckSelect.value = preserveId;
        }
        updateManageDeckState();
    }

    function openManageDecksModal() {
        if (!currentUser) return;
        populateManageDeckSelect();
        manageDecksModal.style.display = 'flex';
    }

    function closeManageDecksModal() {
        manageDecksModal.style.display = 'none';
    }

    menuManageDecksBtn.addEventListener('click', () => {
        closeCornerMenu();
        openManageDecksModal();
    });
    btnManageDecksClose.addEventListener('click', closeManageDecksModal);
    btnManageDecksDone.addEventListener('click', closeManageDecksModal);
    manageDeckSelect.addEventListener('change', updateManageDeckState);

    btnManageBulkEdit.addEventListener('click', () => {
        const deck = availableDecks.find(d => d.id === manageDeckSelect.value);
        if (!deck) return;
        openBulkEditModal(deck);
    });

    btnManageRename.addEventListener('click', () => {
        const deck = availableDecks.find(d => d.id === manageDeckSelect.value);
        if (!deck || !deck.isCustom) return;
        deckToRename = deck;
        renameInput.value = deck.name;
        renameModal.style.display = 'flex';
        renameInput.focus();
    });

    btnManageDelete.addEventListener('click', async () => {
        const deck = availableDecks.find(d => d.id === manageDeckSelect.value);
        if (!deck || !deck.isCustom) return;

        if (playerPage.style.display === 'block') {
            showToast('Cannot delete a database during an active session.', 'error');
            return;
        }

        const confirmed = await showConfirm(
            'Delete Database',
            `Are you sure you want to permanently delete "${deck.name}" and ALL its flashcards? This action cannot be undone.`,
            'Delete Database',
            true
        );
        if (!confirmed) return;

        try {
            const { error: e1 } = await supabase.from('user_flashcards').delete()
                .eq('user_id', currentUser.id).eq('deck_key', deck.id);
            if (e1) throw e1;

            const { error: e2 } = await supabase.from('user_decks').delete()
                .eq('user_id', currentUser.id).eq('deck_key', deck.id);
            if (e2) throw e2;

            selectedDecks = selectedDecks.filter(sd => sd.id !== deck.id);
            showToast('Database deleted successfully.', 'success');
            await fetchUserDecks();
            populateManageDeckSelect();
            syncTodayObservationSnapshotQuietly();
        } catch (err) {
            showToast(`Failed to delete database: ${err.message}`, 'error');
        }
    });

    browseCatalogueBtn.addEventListener('click', async () => {
        if (!currentUser) return;
        const labelSpan = browseCatalogueBtn.querySelector('span');
        browseCatalogueBtn.disabled = true;
        if (labelSpan) labelSpan.textContent = 'Loading Catalogue...';
        try {
            const response = await fetch('./data/decks.json', { cache: 'no-store' });
            if (!response.ok) throw new Error('Could not load data/decks.json');
            const manifest = await response.json();
            catalogueDecks = Array.isArray(manifest.decks) ? manifest.decks : [];

            const userDeckKeys = new Set(availableDecks.map(d => d.id));
            let addedCount = 0;

            catalogueDecks.forEach(bd => {
                if (!userDeckKeys.has(bd.id)) {
                    availableDecks.push({
                        id: bd.id,
                        name: bd.name,
                        file: bd.file,
                        isCustom: false
                    });
                    userDeckKeys.add(bd.id);
                    addedCount++;
                }
            });
            renderDeckList();
            populateManageDeckSelect(manageDeckSelect.value);
            browseCatalogueBtn.style.display = 'none';
            if (addedCount > 0) {
                showToast(`Loaded ${addedCount} built-in databases.`, 'success');
            } else {
                showToast('All built-in databases are already in your list.', 'info');
            }
        } catch (e) {
            showToast(`Failed to load catalogue: ${e.message}`, 'error');
        } finally {
            browseCatalogueBtn.disabled = false;
            if (labelSpan) labelSpan.textContent = 'Browse Built-in Databases';
        }
    });

    function renderDeckList() {
        const hasRenderedCards = deckListContainer.querySelectorAll('.deck-card').length > 0;
        const previouslyCheckedIds = new Set(
            Array.from(deckListContainer.querySelectorAll('input[type="checkbox"]:checked')).map(c => c.value)
        );
        if (!hasRenderedCards) {
            selectedDecks.forEach(sd => previouslyCheckedIds.add(sd.id));
        }

        deckListContainer.innerHTML = '';

        const customDecks = availableDecks.filter(d => d.isCustom);
        const builtInDecksList = availableDecks.filter(d => !d.isCustom);

        function createSpecialModeCard({ id, title, fileTag, stateObj, defaultTotal, tagText, tagTitle }) {
            const isChecked = previouslyCheckedIds.has(id);
            const todayStr = getLocalDate();

            const card = document.createElement('div');
            card.className = 'deck-card' + (isChecked ? ' selected' : '');

            const leftWrap = document.createElement('div');
            leftWrap.className = 'deck-card-left';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'deck-checkbox';
            checkbox.id = `chk-${id}`;
            checkbox.value = id;
            checkbox.dataset.name = title;
            checkbox.dataset.file = fileTag;
            checkbox.checked = isChecked;

            const titleInline = document.createElement('div');
            titleInline.className = 'deck-title-inline';

            const titleSpan = document.createElement('span');
            titleSpan.className = 'deck-card-title';
            titleSpan.textContent = title;
            titleInline.appendChild(titleSpan);

            const statusBadge = document.createElement('span');
            if (stateObj && stateObj.date === todayStr && stateObj.selectedIds.length > 0) {
                const remaining = Math.max(0, stateObj.selectedIds.length - stateObj.completedIds.length);
                if (remaining === 0) {
                    statusBadge.className = 'deck-badge badge-done';
                    statusBadge.textContent = 'Completed';
                } else {
                    statusBadge.className = 'deck-badge badge-due';
                    statusBadge.textContent = `${remaining} left`;
                }
            } else {
                statusBadge.className = 'deck-badge badge-due';
                statusBadge.textContent = `${defaultTotal} cards`;
            }
            titleInline.appendChild(statusBadge);

            leftWrap.appendChild(checkbox);
            leftWrap.appendChild(titleInline);

            const ruleTag = document.createElement('span');
            ruleTag.className = 'deck-daily-tag';
            ruleTag.textContent = tagText;
            ruleTag.title = tagTitle;

            function syncMutualExclusion() {
                if (checkbox.checked) {
                    deckListContainer.querySelectorAll('input.deck-checkbox').forEach(otherChk => {
                        if (otherChk !== checkbox && otherChk.checked) {
                            otherChk.checked = false;
                            const otherCard = otherChk.closest('.deck-card');
                            if (otherCard) otherCard.classList.remove('selected');
                        }
                    });
                }
                card.classList.toggle('selected', checkbox.checked);
                updateStartButton();
            }

            card.addEventListener('click', (e) => {
                if (e.target !== checkbox) {
                    checkbox.checked = !checkbox.checked;
                }
                syncMutualExclusion();
            });

            checkbox.addEventListener('change', syncMutualExclusion);

            card.appendChild(leftWrap);
            card.appendChild(ruleTag);
            return card;
        }

        function createDailyChallengeCard() {
            const dailyLimit = getEffectiveDailyChallengeLimit();
            const hardHalf = Math.ceil(dailyLimit / 2);
            const highHalf = dailyLimit - hardHalf;
            const excludedCount = getEffectiveExploringExcludedDecks().length;
            const exclNote = excludedCount > 0 ? ` (${excludedCount} DB excluded)` : '';
            return createSpecialModeCard({
                id: DAILY_CHALLENGE_ID,
                title: 'Daily Challenge',
                fileTag: 'daily_challenge',
                stateObj: dailyChallengeState,
                defaultTotal: dailyLimit,
                tagText: `${hardHalf} Hard + ${highHalf} High`,
                tagTitle: `Daily Challenge: ${hardHalf} Hard + ${highHalf} High-Level cards/day (Weight = Overdue Days * 2 - Score)${exclNote}`
            });
        }

        function createExploringNewCard() {
            const expMode = getEffectiveExploringMode();
            const excludedCount = getEffectiveExploringExcludedDecks().length;
            const exclNote = excludedCount > 0 ? ` (${excludedCount} DB excluded)` : '';
            if (expMode === 'weighted') {
                const weightedLimit = getEffectiveExploringWeightedLimit();
                return createSpecialModeCard({
                    id: EXPLORING_NEW_ID,
                    title: 'Exploring New',
                    fileTag: 'exploring_new',
                    stateObj: exploringNewState,
                    defaultTotal: weightedLimit,
                    tagText: `Weighted (${weightedLimit})`,
                    tagTitle: `Exploring New: up to ${weightedLimit} weighted New cards (min 1 per eligible DB)${exclNote}`
                });
            }
            const dbCount = getEffectiveExploringDbCount();
            const cardsPerDb = getEffectiveExploringCardsPerDb();
            return createSpecialModeCard({
                id: EXPLORING_NEW_ID,
                title: 'Exploring New',
                fileTag: 'exploring_new',
                stateObj: exploringNewState,
                defaultTotal: dbCount * cardsPerDb,
                tagText: `${dbCount} DBs x ${cardsPerDb}`,
                tagTitle: `Exploring New: up to ${cardsPerDb} New cards each from top ${dbCount} Due(New) databases${exclNote}`
            });
        }

        function createDeckCard(deck) {
            const isChecked = previouslyCheckedIds.has(deck.id);

            const card = document.createElement('div');
            card.className = 'deck-card' + (isChecked ? ' selected' : '');

            const leftWrap = document.createElement('div');
            leftWrap.className = 'deck-card-left';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'deck-checkbox';
            checkbox.id = `chk-${deck.id}`;
            checkbox.value = deck.id;
            checkbox.dataset.name = deck.name;
            checkbox.dataset.file = deck.file;
            checkbox.checked = isChecked;

            const titleInline = document.createElement('div');
            titleInline.className = 'deck-title-inline';

            const titleSpan = document.createElement('span');
            titleSpan.className = 'deck-card-title';
            titleSpan.textContent = deck.name;
            titleInline.appendChild(titleSpan);

            // Inline status badge (Due Today / Caught up / 0 cards / Built-in)
            const stat = deckStatsMap.get(deck.id);
            const statusBadge = document.createElement('span');
            if (stat) {
                if (stat.due > 0) {
                    statusBadge.className = 'deck-badge badge-due';
                    statusBadge.textContent = `${stat.due} due`;
                } else if (stat.total > 0) {
                    statusBadge.className = 'deck-badge badge-done';
                    statusBadge.textContent = 'Caught up';
                } else {
                    statusBadge.className = 'deck-badge badge-neutral';
                    statusBadge.textContent = '0 cards';
                }
            } else {
                statusBadge.className = 'deck-badge badge-neutral';
                statusBadge.textContent = 'Built-in';
            }
            titleInline.appendChild(statusBadge);

            leftWrap.appendChild(checkbox);
            leftWrap.appendChild(titleInline);

            // Compact Hard Limit Input (Right Side)
            const savedLimit = localStorage.getItem(`sfp_limit_${deck.id}`);
            const initialLimit = savedLimit ? (parseInt(savedLimit, 10) || 5) : 5;

            const limitInput = document.createElement('input');
            limitInput.type = 'number';
            limitInput.className = 'deck-limit-input';
            limitInput.id = `limit-${deck.id}`;
            limitInput.value = String(initialLimit);
            limitInput.min = '5';
            limitInput.max = '200';

            function updateLimitTooltip(limitVal) {
                const hintText = `Hard Limit (~${estimateChunkSize(limitVal)} cards/chunk)`;
                limitInput.title = hintText;
                limitInput.setAttribute('aria-label', hintText);
            }
            updateLimitTooltip(initialLimit);

            limitInput.addEventListener('click', (e) => {
                e.stopPropagation();
            });

            limitInput.addEventListener('input', () => {
                const raw = parseInt(limitInput.value, 10);
                const previewVal = (!Number.isNaN(raw) && raw >= 5) ? raw : 5;
                updateLimitTooltip(previewVal);
                updateStartButton();
            });

            limitInput.addEventListener('change', (e) => {
                let val = parseInt(e.target.value, 10);
                if (Number.isNaN(val) || val < 5) val = 5;
                if (val > 200) val = 200;
                e.target.value = val;
                updateLimitTooltip(val);
                localStorage.setItem(`sfp_limit_${deck.id}`, val);
                updateStartButton();
            });

            function uncheckSpecialModesIfNeeded() {
                if (checkbox.checked) {
                    [DAILY_CHALLENGE_ID, EXPLORING_NEW_ID].forEach(specialId => {
                        const specialChk = document.getElementById(`chk-${specialId}`);
                        if (specialChk && specialChk.checked) {
                            specialChk.checked = false;
                            const specialCard = specialChk.closest('.deck-card');
                            if (specialCard) specialCard.classList.remove('selected');
                        }
                    });
                }
            }

            // Whole-card click to toggle selection
            card.addEventListener('click', (e) => {
                if (e.target === limitInput || e.target.closest('.deck-limit-input')) return;
                if (e.target !== checkbox) {
                    checkbox.checked = !checkbox.checked;
                }
                uncheckSpecialModesIfNeeded();
                card.classList.toggle('selected', checkbox.checked);
                updateStartButton();
            });

            checkbox.addEventListener('change', () => {
                uncheckSpecialModesIfNeeded();
                card.classList.toggle('selected', checkbox.checked);
                updateStartButton();
            });

            card.appendChild(leftWrap);
            card.appendChild(limitInput);
            return card;
        }

        const grid = document.createElement('div');
        grid.className = 'deck-grid';
        grid.appendChild(createDailyChallengeCard());
        grid.appendChild(createExploringNewCard());
        [...customDecks, ...builtInDecksList].forEach(d => grid.appendChild(createDeckCard(d)));
        deckListContainer.appendChild(grid);

        if (availableDecks.length === 0) {
            const emptyHint = document.createElement('p');
            emptyHint.style.cssText = 'font-size:0.86rem; color:var(--text-secondary); margin:10px 0 0;';
            emptyHint.textContent = 'No other databases yet. Use Menu > Personal Database Creation or Edit Databases > Browse Built-in Databases.';
            deckListContainer.appendChild(emptyHint);
        }

        updateStartButton();
    }

    function updateStartButton() {
        const checkboxes = deckListContainer.querySelectorAll('input[type="checkbox"]:checked');
        const count = checkboxes.length;

        if (count === 0) {
            if (stickySummaryTitle) stickySummaryTitle.textContent = 'No databases selected';
            if (stickySummarySub) stickySummarySub.textContent = 'Click any database card above to select';
            setStartButtonContent('Select Database', true);
            return;
        }

        const dailyChk = Array.from(checkboxes).find(chk => chk.value === DAILY_CHALLENGE_ID);
        if (dailyChk) {
            const todayStr = getLocalDate();
            const dailyLimit = getEffectiveDailyChallengeLimit();
            const hardHalf = Math.ceil(dailyLimit / 2);
            const highHalf = dailyLimit - hardHalf;
            if (stickySummaryTitle) stickySummaryTitle.textContent = 'Daily Challenge Selected';
            if (dailyChallengeState && dailyChallengeState.date === todayStr && dailyChallengeState.selectedIds.length > 0) {
                const total = dailyChallengeState.selectedIds.length;
                const remaining = Math.max(0, total - dailyChallengeState.completedIds.length);
                const activeHard = Math.ceil(total / 2);
                const activeHigh = total - activeHard;
                if (stickySummarySub) {
                    stickySummarySub.textContent = remaining === 0
                        ? `All ${total} cards completed for today`
                        : `${remaining} of ${total} cards remaining today (${activeHard} Hard + ${activeHigh} High)`;
                }
            } else if (stickySummarySub) {
                stickySummarySub.textContent = `Up to ${dailyLimit} cards (${hardHalf} Hard + ${highHalf} High-Level) across all databases`;
            }
            setStartButtonContent('Start Daily Challenge', false);
            return;
        }

        const exploringChk = Array.from(checkboxes).find(chk => chk.value === EXPLORING_NEW_ID);
        if (exploringChk) {
            const todayStr = getLocalDate();
            const expMode = getEffectiveExploringMode();
            const dbCount = getEffectiveExploringDbCount();
            const cardsPerDb = getEffectiveExploringCardsPerDb();
            const weightedLimit = getEffectiveExploringWeightedLimit();
            const modeLabel = expMode === 'weighted' ? `Weighted (${weightedLimit})` : `${dbCount} DBs x ${cardsPerDb}`;
            if (stickySummaryTitle) stickySummaryTitle.textContent = 'Exploring New Selected';
            if (exploringNewState && exploringNewState.date === todayStr && exploringNewState.selectedIds.length > 0) {
                const total = exploringNewState.selectedIds.length;
                const remaining = Math.max(0, total - exploringNewState.completedIds.length);
                if (stickySummarySub) {
                    stickySummarySub.textContent = remaining === 0
                        ? `All ${total} New cards completed for today`
                        : `${remaining} of ${total} New cards remaining today (${modeLabel})`;
                }
            } else if (stickySummarySub) {
                stickySummarySub.textContent = expMode === 'weighted'
                    ? `Up to ${weightedLimit} weighted New cards (min 1 per eligible DB)`
                    : `Up to ${dbCount * cardsPerDb} New cards (${cardsPerDb}/DB from top ${dbCount} Due(New) DBs)`;
            }
            setStartButtonContent('Start Exploring New', false);
            return;
        }

        let totalDue = 0;
        let approxChunk = 0;

        checkboxes.forEach(chk => {
            const limitEl = document.getElementById(`limit-${chk.value}`);
            const rawLimit = limitEl ? parseInt(limitEl.value, 10) : 5;
            const limit = (!Number.isNaN(rawLimit) && rawLimit >= 5) ? rawLimit : 5;
            const estChunk = estimateChunkSize(limit);
            const stat = deckStatsMap.get(chk.value);

            if (stat) {
                totalDue += stat.due;
                approxChunk += Math.min(stat.due, estChunk);
            } else {
                approxChunk += estChunk;
            }
        });

        if (stickySummaryTitle) {
            stickySummaryTitle.textContent = `${count} ${count === 1 ? 'Database' : 'Databases'} Selected`;
        }
        if (stickySummarySub) {
            stickySummarySub.textContent = `~${approxChunk} cards in chunk • ${totalDue} due today`;
        }
        setStartButtonContent('Start Learning', false);
    }

    // --- Bulk Edit Modal Logic ---
    async function openBulkEditModal(deck) {
        if (!currentUser) return;
        bulkEditingDeck = deck;
        bulkOriginalCards = [];
        bulkEditTitle.textContent = `Edit: ${deck.name}`;
        bulkEditCount.textContent = 'Loading...';
        bulkEditTextarea.value = '';
        bulkEditTextarea.disabled = true;
        btnBulkSave.disabled = true;
        bulkEditStatus.textContent = 'Fetching cards from database...';
        bulkEditStatus.style.color = 'var(--text-secondary)';
        bulkEditModal.style.display = 'flex';

        try {
            await importDeckForUserIfNeeded(deck);

            const fetchedCards = [];
            const fetchLimit = 1000;
            let fetchOffset = 0;
            let hasMore = true;

            while (hasMore) {
                const { data: pageCards, error } = await supabase.from('user_flashcards')
                    .select('id,deck_key,question,answer,level,score,next_review,pass_streak,new_consecutive')
                    .eq('user_id', currentUser.id)
                    .eq('deck_key', deck.id)
                    .order('id', { ascending: true })
                    .range(fetchOffset, fetchOffset + fetchLimit - 1);

                if (error) throw error;
                if (pageCards && pageCards.length > 0) {
                    fetchedCards.push(...pageCards);
                    fetchOffset += fetchLimit;
                    if (pageCards.length < fetchLimit) hasMore = false;
                } else {
                    hasMore = false;
                }
            }

            bulkOriginalCards = fetchedCards;
            bulkEditTextarea.value = fetchedCards.map(c => `${c.question} > ${c.answer}`).join('\n');
            bulkEditCount.textContent = `${fetchedCards.length} cards`;
            bulkEditStatus.textContent = '';
            bulkEditTextarea.disabled = false;
            btnBulkSave.disabled = false;
            bulkEditTextarea.focus();
        } catch (err) {
            bulkEditStatus.textContent = `Failed to load cards: ${err.message}`;
            bulkEditStatus.style.color = 'var(--btn-fail-bg)';
        }
    }

    btnBulkCancel.addEventListener('click', () => {
        bulkEditModal.style.display = 'none';
        bulkEditingDeck = null;
        bulkOriginalCards = [];
    });

    btnBulkSave.addEventListener('click', async () => {
        if (!currentUser || !bulkEditingDeck) return;

        const lines = bulkEditTextarea.value.split(/\r?\n/);
        const parsedLines = [];
        const errors = [];

        lines.forEach((line, idx) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            const sepIdx = trimmed.indexOf('>');
            if (sepIdx === -1) {
                errors.push(`Line ${idx + 1}: Missing '>' separator`);
                return;
            }
            const q = trimmed.slice(0, sepIdx).trim();
            const a = trimmed.slice(sepIdx + 1).trim();
            if (!q || !a) {
                errors.push(`Line ${idx + 1}: Empty Question or Answer`);
                return;
            }
            parsedLines.push({ question: q, answer: a });
        });

        if (errors.length > 0) {
            bulkEditStatus.textContent = `Formatting error found (${errors.length}): ${errors[0]} — Every line must use 'Question > Answer' format.`;
            bulkEditStatus.style.color = 'var(--btn-fail-bg)';
            return;
        }

        btnBulkSave.disabled = true;
        bulkEditTextarea.disabled = true;
        bulkEditStatus.textContent = 'Saving changes to cloud...';
        bulkEditStatus.style.color = 'var(--msg-info-text)';

        try {
            const todayStr = getLocalDate();
            const usedOriginalIds = new Set();

            const byQuestion = new Map();
            const byAnswer = new Map();
            bulkOriginalCards.forEach(orig => {
                if (!byQuestion.has(orig.question)) byQuestion.set(orig.question, []);
                byQuestion.get(orig.question).push(orig);

                if (!byAnswer.has(orig.answer)) byAnswer.set(orig.answer, []);
                byAnswer.get(orig.answer).push(orig);
            });

            const matchedOriginals = new Array(parsedLines.length).fill(null);

            parsedLines.forEach((item, i) => {
                const candidates = byQuestion.get(item.question) || [];
                const match = candidates.find(c => !usedOriginalIds.has(c.id));
                if (match) {
                    matchedOriginals[i] = match;
                    usedOriginalIds.add(match.id);
                }
            });

            parsedLines.forEach((item, i) => {
                if (matchedOriginals[i]) return;
                const candidates = byAnswer.get(item.answer) || [];
                const match = candidates.find(c => !usedOriginalIds.has(c.id));
                if (match) {
                    matchedOriginals[i] = match;
                    usedOriginalIds.add(match.id);
                }
            });

            const finalRows = parsedLines.map((item, i) => {
                const orig = matchedOriginals[i];
                if (orig) {
                    return cardToCloudRow({
                        ...orig,
                        deck_key: bulkEditingDeck.id,
                        question: item.question,
                        answer: item.answer
                    });
                }
                return cardToCloudRow({
                    id: crypto.randomUUID(),
                    deck_key: bulkEditingDeck.id,
                    question: item.question,
                    answer: item.answer,
                    level: 0,
                    score: 0,
                    next_review: todayStr,
                    pass_streak: 0,
                    new_consecutive: 0
                });
            });

            const deletedIds = bulkOriginalCards
                .filter(orig => !usedOriginalIds.has(orig.id))
                .map(orig => orig.id);

            for (let i = 0; i < deletedIds.length; i += 200) {
                const { error: delErr } = await supabase.from('user_flashcards')
                    .delete()
                    .eq('user_id', currentUser.id)
                    .eq('deck_key', bulkEditingDeck.id)
                    .in('id', deletedIds.slice(i, i + 200));
                if (delErr) throw delErr;
            }

            for (let i = 0; i < finalRows.length; i += 200) {
                const { error: upsertErr } = await supabase.from('user_flashcards')
                    .upsert(finalRows.slice(i, i + 200), { onConflict: 'id' });
                if (upsertErr) throw upsertErr;
            }

            bulkEditModal.style.display = 'none';
            bulkEditingDeck = null;
            bulkOriginalCards = [];
            showToast(`Saved successfully. Total cards: ${finalRows.length}`, 'success');
            await fetchUserDecks();
            syncTodayObservationSnapshotQuietly();
        } catch (err) {
            bulkEditStatus.textContent = `Save failed: ${err.message}`;
            bulkEditStatus.style.color = 'var(--btn-fail-bg)';
        } finally {
            btnBulkSave.disabled = false;
            bulkEditTextarea.disabled = false;
        }
    });

    btnRenameCancel.onclick = () => {
        renameModal.style.display = 'none';
        deckToRename = null;
    };

    renameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            btnRenameSave.click();
        }
    });

    btnRenameSave.onclick = async () => {
        const newName = renameInput.value.trim();
        if (!newName || !deckToRename) return;
        try {
            const { error } = await supabase.from('user_decks')
                .update({ deck_name: newName })
                .eq('user_id', currentUser.id)
                .eq('deck_key', deckToRename.id);
            if (error) throw error;
            renameModal.style.display = 'none';

            const inSelected = selectedDecks.find(sd => sd.id === deckToRename.id);
            if (inSelected) inSelected.name = newName;

            showToast('Database renamed.', 'success');
            await fetchUserDecks();
        } catch (err) {
            showToast(`Rename failed: ${err.message}`, 'error');
        }
    };

    function parseCreationText(text) {
        const todayStr = getLocalDate();
        const parsed = [];
        const errors = [];
        const lines = text.split(/\r?\n/);

        lines.forEach((line, index) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            const parts = trimmed.split(/\s*>\s*/);
            if (parts.length < 2 || !parts[0].trim() || !parts[1].trim()) {
                errors.push(`Line ${index + 1}: Missing Question or Answer`);
                return;
            }
            parsed.push({
                id: crypto.randomUUID(),
                question: parts[0].trim(),
                answer: parts[1].trim(),
                level: (parts.length > 2 && !Number.isNaN(parseInt(parts[2], 10))) ? parseInt(parts[2], 10) : 0,
                score: (parts.length > 3 && !Number.isNaN(parseInt(parts[3], 10))) ? parseInt(parts[3], 10) : 0,
                next_review: (parts.length > 4 && parts[4].trim() !== '') ? parts[4].trim() : todayStr,
                pass_streak: (parts.length > 5 && !Number.isNaN(parseInt(parts[5], 10))) ? parseInt(parts[5], 10) : 0,
                new_consecutive: (parts.length > 6 && !Number.isNaN(parseInt(parts[6], 10))) ? parseInt(parts[6], 10) : 0
            });
        });
        return { parsed, errors };
    }

    createDbBtn.addEventListener('click', async () => {
        if (!currentUser) return;
        createDbFeedback.textContent = '';
        createDbFeedback.style.color = 'var(--text-body)';

        const dbName = createDbName.value.trim();
        if (!dbName) {
            createDbFeedback.textContent = 'Please enter a database name.';
            createDbFeedback.style.color = 'var(--btn-fail-bg)';
            return;
        }

        let rawText = createDbText.value;
        const file = createDbFile.files[0];

        if (!rawText.trim() && !file) {
            createDbFeedback.textContent = 'Please upload a TXT file or paste content.';
            createDbFeedback.style.color = 'var(--btn-fail-bg)';
            return;
        }

        createDbBtn.disabled = true;
        createDbBtn.textContent = 'Creating...';

        try {
            if (file) {
                rawText = await file.text();
            }

            const { parsed, errors } = parseCreationText(rawText);

            if (errors.length > 0) {
                const proceed = await showConfirm(
                    'Formatting Warnings',
                    `Found ${errors.length} formatting errors.\nFirst error: ${errors[0]}\n\nDo you want to discard invalid lines and proceed with ${parsed.length} valid cards?`,
                    'Proceed',
                    false
                );
                if (!proceed) throw new Error('Creation aborted due to formatting errors.');
            }

            if (parsed.length === 0) {
                throw new Error('No valid flashcards found. Cannot create empty database.');
            }

            const newDeckKey = `custom:${crypto.randomUUID()}`;

            const { error: e1 } = await supabase.from('user_decks').insert({
                user_id: currentUser.id,
                deck_key: newDeckKey,
                deck_name: dbName
            });
            if (e1) throw e1;

            const rows = parsed.map(c => {
                c.deck_key = newDeckKey;
                return cardToCloudRow(c);
            });

            let insertionSuccess = true;
            for (let i = 0; i < rows.length; i += 200) {
                const { error: e2 } = await supabase.from('user_flashcards').insert(rows.slice(i, i + 200));
                if (e2) {
                    insertionSuccess = false;
                    console.error('Insertion failed at batch', i, e2);
                    break;
                }
            }

            if (!insertionSuccess) {
                await supabase.from('user_flashcards').delete().eq('user_id', currentUser.id).eq('deck_key', newDeckKey);
                await supabase.from('user_decks').delete().eq('user_id', currentUser.id).eq('deck_key', newDeckKey);
                throw new Error('Failed to insert cards completely. Database creation rolled back.');
            }

            createDbName.value = '';
            createDbText.value = '';
            createDbFile.value = '';
            closePersonalDbModal();
            showToast(`"${dbName}" created with ${parsed.length} cards.`, 'success');

            await fetchUserDecks();
            syncTodayObservationSnapshotQuietly();
        } catch (err) {
            createDbFeedback.textContent = err.message;
            createDbFeedback.style.color = 'var(--btn-fail-bg)';
        } finally {
            createDbBtn.disabled = false;
            createDbBtn.textContent = 'Create Database';
        }
    });

    async function importDeckForUserIfNeeded(deck) {
        if (deck.file === 'personal') return;

        const { data: savedDeck, error: e1 } = await supabase
            .from('user_decks')
            .select('id')
            .eq('user_id', currentUser.id)
            .eq('deck_key', deck.id).maybeSingle();

        if (e1) throw e1;
        if (savedDeck) {
            deck.file = 'personal';
            return;
        }

        const response = await fetch(deck.file, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Could not fetch ${deck.file}`);
        const text = await response.text();
        const { parsed } = parseCreationText(text);

        const { error: e2 } = await supabase
            .from('user_decks')
            .upsert({ user_id: currentUser.id, deck_key: deck.id, deck_name: deck.name }, { onConflict: 'user_id,deck_key' });
        if (e2) throw e2;

        if (parsed.length > 0) {
            const { data: existingCards, error: e3 } = await supabase
                .from('user_flashcards')
                .select('question')
                .eq('user_id', currentUser.id)
                .eq('deck_key', deck.id);
            if (e3) throw e3;

            const existingSet = new Set((existingCards || []).map(c => c.question));
            const newCards = parsed.filter(c => !existingSet.has(c.question));

            if (newCards.length > 0) {
                const rows = newCards.map(c => {
                    c.deck_key = deck.id;
                    return cardToCloudRow(c);
                });
                for (let i = 0; i < rows.length; i += 200) {
                    const { error: e4 } = await supabase.from('user_flashcards').insert(rows.slice(i, i + 200));
                    if (e4) throw e4;
                }
            }
        }
        deck.file = 'personal';
    }

    async function initializeSignedInUser() {
        if (!currentUser) return;
        const targetId = currentUser.id;
        loadedUserId = targetId;
        await Promise.all([
            fetchUserSettings(),
            fetchUserDecks()
        ]);
        renderDeckList();
        if (currentUser && currentUser.id === targetId) {
            syncTodayObservationSnapshotQuietly();
        }
    }

    authPassword.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            loginBtn.click();
        }
    });

    loginBtn.addEventListener('click', async () => {
        const email = authEmail.value.trim();
        const password = authPassword.value;
        if (!email || !password) return setAuthFeedback('Enter your email and password.', 'error');
        if (!CLOUD_CONFIGURED) return setAuthFeedback('Set your Supabase URL and publishable key in config.js first.', 'error');
        loginBtn.disabled = true;
        try {
            const { data, error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw error;
            currentUser = data.user;
            setAuthFeedback('', 'info');
            updateAuthUI();
            await initializeSignedInUser();
        } catch (error) {
            setAuthFeedback(error.message || 'Login failed.', 'error');
        } finally {
            loginBtn.disabled = false;
        }
    });

    signupBtn.addEventListener('click', async () => {
        const email = authEmail.value.trim();
        const password = authPassword.value;
        if (!email || !password) return setAuthFeedback('Enter your email and password.', 'error');
        if (password.length < 8) return setAuthFeedback('Use a password with at least 8 characters.', 'error');
        if (!CLOUD_CONFIGURED) return setAuthFeedback('Set your Supabase URL and publishable key in config.js first.', 'error');
        signupBtn.disabled = true;
        try {
            const { data, error } = await supabase.auth.signUp({ email, password });
            if (error) throw error;
            if (data.session && data.user) {
                currentUser = data.user;
                setAuthFeedback('', 'info');
                updateAuthUI();
                await initializeSignedInUser();
            } else {
                setAuthFeedback('Account created. Check your email to confirm, then log in.', 'success');
            }
        } catch (error) {
            setAuthFeedback(error.message || 'Account creation failed.', 'error');
        } finally {
            signupBtn.disabled = false;
        }
    });

    logoutBtn.addEventListener('click', async () => {
        closeCornerMenu();
        await observationSyncChain;
        await supabase.auth.signOut();
        currentUser = null;
        loadedUserId = null;
        resetSessionState();
        updateAuthUI();
        setAuthFeedback('You have been logged out.', 'success');
        setCloudStatus('Sign in to sync your data.');
    });

    if (CLOUD_CONFIGURED) {
        supabase.auth.getSession().then(({ data }) => {
            currentUser = data?.session?.user || null;
            updateAuthUI();
            if (currentUser && loadedUserId !== currentUser.id) {
                initializeSignedInUser().catch(e => showToast(e.message, 'error'));
            }
        });

        supabase.auth.onAuthStateChange((event, session) => {
            currentUser = session?.user || null;
            if (!currentUser) {
                loadedUserId = null;
                resetSessionState();
                updateAuthUI();
                return;
            }
            updateAuthUI();
            if (loadedUserId !== currentUser.id) {
                initializeSignedInUser().catch(e => showToast(e.message, 'error'));
            }
        });
    }

    // --- Core Chunk Generation (Preserved) ---
    function generateChunkForDeck(dueCards, hardWordsLimit) {
        const todayStr = getLocalDate();
        const todayDate = new Date(todayStr);

        const newLimit = getEffectiveNewLimit();
        const reviewLimit = Math.max(0, (hardWordsLimit * 2) - newLimit);
        const totalTarget = hardWordsLimit + reviewLimit + newLimit;

        const newPool = [];
        const highLevelPool = [];
        const hardPool = [];

        dueCards.forEach(card => {
            if (card.level === 0 && card.score === 0) {
                newPool.push(card);
            } else if (card.level >= 2) {
                highLevelPool.push(card);
            } else {
                hardPool.push(card);
            }
        });

        const getOverdueDays = (reviewDateStr) => {
            const reviewDate = new Date(reviewDateStr);
            const diffTime = todayDate - reviewDate;
            return diffTime > 0 ? Math.floor(diffTime / (1000 * 60 * 60 * 24)) : 0;
        };

        const prioritySort = (a, b) => {
            const weightA = (getOverdueDays(a.next_review) * 2) - a.score;
            const weightB = (getOverdueDays(b.next_review) * 2) - b.score;
            return weightB - weightA;
        };

        hardPool.sort(prioritySort);
        highLevelPool.sort(prioritySort);
        newPool.sort(() => Math.random() - 0.5);

        const selectedHard = hardPool.slice(0, hardWordsLimit);
        const selectedReview = highLevelPool.slice(0, reviewLimit);
        const selectedNew = newPool.slice(0, newLimit);

        const currentSelectedTotal = selectedHard.length + selectedReview.length + selectedNew.length;
        let selectedFiller = [];

        if (currentSelectedTotal < totalTarget) {
            const remainingDue = [
                ...hardPool.slice(hardWordsLimit),
                ...highLevelPool.slice(reviewLimit),
                ...newPool.slice(newLimit)
            ];
            if (remainingDue.length > 0) {
                const shortfall = totalTarget - currentSelectedTotal;
                remainingDue.sort((a, b) => {
                    const fillerA = (getOverdueDays(a.next_review) * 2) + a.score;
                    const fillerB = (getOverdueDays(b.next_review) * 2) + b.score;
                    return fillerB - fillerA;
                });
                selectedFiller = remainingDue.slice(0, shortfall);
            }
        }

        selectedHard.forEach(card => card._shuffleWeight = (Math.random() * 0.7) - 0.5);
        selectedReview.forEach(card => card._shuffleWeight = (Math.random() * 0.8) - 0.4);
        selectedNew.forEach(card => card._shuffleWeight = (Math.random() * 0.9) - 0.5);
        selectedFiller.forEach(card => card._shuffleWeight = (Math.random() * 0.8) - 0.3);

        const finalQueue = [...selectedHard, ...selectedReview, ...selectedNew, ...selectedFiller];
        finalQueue.sort((a, b) => a._shuffleWeight - b._shuffleWeight);
        finalQueue.forEach(card => delete card._shuffleWeight);

        return finalQueue;
    }

    // --- Daily Challenge & Exploring New State / Selection ---
    const SPECIAL_MODES = {
        daily: {
            table: 'daily_challenge_state',
            label: 'Daily Challenge',
            emptyMsg: 'No Hard or High-Level cards available for Daily Challenge yet. Study some New cards first.',
            emptyCloud: 'No eligible cards for Daily Challenge.',
            completeText: 'Daily Challenge complete for today!',
            getState: () => dailyChallengeState,
            setState: (val) => { dailyChallengeState = val; },
            getSyncChain: () => dailyChallengeSyncChain,
            setSyncChain: (p) => { dailyChallengeSyncChain = p; },
            isActive: () => isDailyChallengeActive,
            setActive: (flag) => { isDailyChallengeActive = flag; }
        },
        exploring: {
            table: 'exploring_new_state',
            label: 'Exploring New',
            emptyMsg: 'No New cards available for Exploring New across your databases.',
            emptyCloud: 'No eligible New cards for Exploring New.',
            completeText: 'Exploring New complete for today!',
            getState: () => exploringNewState,
            setState: (val) => { exploringNewState = val; },
            getSyncChain: () => exploringNewSyncChain,
            setSyncChain: (p) => { exploringNewSyncChain = p; },
            isActive: () => isExploringNewActive,
            setActive: (flag) => { isExploringNewActive = flag; }
        }
    };

    async function fetchSpecialState(modeKey, strict = false) {
        const cfg = SPECIAL_MODES[modeKey];
        if (!currentUser) {
            cfg.setState(null);
            return null;
        }
        try {
            const { data, error } = await supabase
                .from(cfg.table)
                .select('challenge_date,selected_card_ids,completed_card_ids')
                .eq('user_id', currentUser.id)
                .maybeSingle();

            if (error) {
                if (strict) {
                    throw new Error(`${cfg.label} table unavailable (${error.message}). Please run the Supabase SQL setup first.`);
                }
                console.warn(`${cfg.label} state fetch warning:`, error.message);
                cfg.setState(null);
                return null;
            }
            if (!data) {
                cfg.setState(null);
                return null;
            }
            const parsed = {
                date: String(data.challenge_date || ''),
                selectedIds: Array.isArray(data.selected_card_ids) ? data.selected_card_ids : [],
                completedIds: Array.isArray(data.completed_card_ids) ? data.completed_card_ids : []
            };
            cfg.setState(parsed);
            return parsed;
        } catch (err) {
            if (strict) throw err;
            console.warn(`${cfg.label} state error:`, err);
            cfg.setState(null);
            return null;
        }
    }

    function fetchDailyChallengeState(strict = false) {
        return fetchSpecialState('daily', strict);
    }

    function fetchExploringNewState(strict = false) {
        return fetchSpecialState('exploring', strict);
    }

    async function persistSpecialState(modeKey, stateObj) {
        if (!currentUser || !stateObj) return;
        const cfg = SPECIAL_MODES[modeKey];
        const { error } = await supabase
            .from(cfg.table)
            .upsert({
                user_id: currentUser.id,
                challenge_date: stateObj.date,
                selected_card_ids: stateObj.selectedIds,
                completed_card_ids: stateObj.completedIds,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' });
        if (error) throw error;
    }

    function queueSpecialStateSave(modeKey, stateSnapshot) {
        const cfg = SPECIAL_MODES[modeKey];
        const nextChain = cfg.getSyncChain()
            .catch(() => {})
            .then(() => persistSpecialState(modeKey, stateSnapshot));
        cfg.setSyncChain(nextChain);
        return nextChain;
    }

    function queueDailyChallengeSave(stateSnapshot) {
        return queueSpecialStateSave('daily', stateSnapshot);
    }

    function queueExploringNewSave(stateSnapshot) {
        return queueSpecialStateSave('exploring', stateSnapshot);
    }

    function shuffleArrayInPlace(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    function selectDailyChallengeCards(allCards, todayStr, totalOverride = null) {
        const todayDate = new Date(todayStr);
        const getOverdueDays = (reviewDateStr) => {
            if (!reviewDateStr) return 0;
            const reviewDate = new Date(reviewDateStr);
            const diffTime = todayDate - reviewDate;
            return diffTime > 0 ? Math.floor(diffTime / (1000 * 60 * 60 * 24)) : 0;
        };

        const calcWeight = (card) => {
            const overdueDays = getOverdueDays(card.next_review);
            const score = Number(card.score) || 0;
            return (overdueDays * 2) - score;
        };

        const prioritySort = (a, b) => {
            const weightDiff = calcWeight(b) - calcWeight(a);
            if (weightDiff !== 0) return weightDiff;
            return String(a.next_review || todayStr).localeCompare(String(b.next_review || todayStr));
        };

        const dueHardPool = [];
        const dueHighPool = [];
        const futureHardPool = [];
        const futureHighPool = [];
        const excludedSet = new Set(getEffectiveExploringExcludedDecks());

        allCards.forEach(raw => {
            if (excludedSet.has(raw.deck_key)) return;
            const card = {
                ...raw,
                level: Number(raw.level) || 0,
                score: Number(raw.score) || 0,
                pass_streak: Number(raw.pass_streak) || 0,
                new_consecutive: Number(raw.new_consecutive) || 0
            };
            const isNew = (card.level === 0 && card.score === 0);
            if (isNew) return;

            const isDue = (card.next_review || todayStr) <= todayStr;
            if (card.level >= 2) {
                if (isDue) dueHighPool.push(card);
                else futureHighPool.push(card);
            } else {
                if (isDue) dueHardPool.push(card);
                else futureHardPool.push(card);
            }
        });

        dueHardPool.sort(prioritySort);
        dueHighPool.sort(prioritySort);
        futureHardPool.sort(prioritySort);
        futureHighPool.sort(prioritySort);

        const targetTotal = (Number.isInteger(totalOverride) && totalOverride >= 1)
            ? totalOverride
            : getEffectiveDailyChallengeLimit();
        const targetHard = Math.ceil(targetTotal / 2);
        const targetHigh = targetTotal - targetHard;

        // 1) Pick up to targetHard + targetHigh from due cards first
        const selectedHard = dueHardPool.slice(0, targetHard);
        const selectedHigh = dueHighPool.slice(0, targetHigh);

        // 2) Backfill from remaining due cards if either pool had fewer than its target
        const dueHardRest = dueHardPool.slice(selectedHard.length);
        const dueHighRest = dueHighPool.slice(selectedHigh.length);
        let remainingSlots = targetTotal - (selectedHard.length + selectedHigh.length);
        if (remainingSlots > 0) {
            const dueBackfill = [...dueHardRest, ...dueHighRest].sort(prioritySort).slice(0, remainingSlots);
            dueBackfill.forEach(c => {
                if (c.level >= 2) selectedHigh.push(c);
                else selectedHard.push(c);
            });
        }

        // 3) If total due Hard + High-Level < targetTotal, top up using non-due Hard/High-Level cards
        remainingSlots = targetTotal - (selectedHard.length + selectedHigh.length);
        if (remainingSlots > 0) {
            const needHard = Math.max(0, targetHard - selectedHard.length);
            const needHigh = Math.max(0, targetHigh - selectedHigh.length);
            const extraHard = futureHardPool.slice(0, Math.min(needHard, remainingSlots));
            selectedHard.push(...extraHard);
            remainingSlots = targetTotal - (selectedHard.length + selectedHigh.length);

            if (remainingSlots > 0) {
                const extraHigh = futureHighPool.slice(0, Math.min(needHigh, remainingSlots));
                selectedHigh.push(...extraHigh);
                remainingSlots = targetTotal - (selectedHard.length + selectedHigh.length);
            }

            if (remainingSlots > 0) {
                const usedIds = new Set([...selectedHard.map(c => c.id), ...selectedHigh.map(c => c.id)]);
                const futureBackfill = [...futureHardPool, ...futureHighPool]
                    .filter(c => !usedIds.has(c.id))
                    .sort(prioritySort)
                    .slice(0, remainingSlots);
                futureBackfill.forEach(c => {
                    if (c.level >= 2) selectedHigh.push(c);
                    else selectedHard.push(c);
                });
            }
        }

        const combined = [...selectedHard, ...selectedHigh].slice(0, targetTotal);
        return shuffleArrayInPlace(combined);
    }

    function selectExploringNewCards(allCards, todayStr, dbCountOverride = null, cardsPerDbOverride = null) {
        const expMode = getEffectiveExploringMode();
        const excludedSet = new Set(getEffectiveExploringExcludedDecks());
        const dbCount = (Number.isInteger(dbCountOverride) && dbCountOverride >= 1)
            ? dbCountOverride
            : getEffectiveExploringDbCount();
        const cardsPerDb = (Number.isInteger(cardsPerDbOverride) && cardsPerDbOverride >= 1)
            ? cardsPerDbOverride
            : getEffectiveExploringCardsPerDb();
        const weightedLimit = getEffectiveExploringWeightedLimit();

        const newByDeck = new Map();
        allCards.forEach(raw => {
            if (excludedSet.has(raw.deck_key)) return;
            const card = {
                ...raw,
                level: Number(raw.level) || 0,
                score: Number(raw.score) || 0,
                pass_streak: Number(raw.pass_streak) || 0,
                new_consecutive: Number(raw.new_consecutive) || 0
            };
            const isDueNew = (card.level === 0 && card.score === 0 && (card.next_review || todayStr) <= todayStr);
            if (!isDueNew) return;
            if (!newByDeck.has(card.deck_key)) {
                newByDeck.set(card.deck_key, []);
            }
            newByDeck.get(card.deck_key).push(card);
        });

        const sortedGroups = Array.from(newByDeck.entries())
            .sort((a, b) => (b[1].length - a[1].length) || String(a[0]).localeCompare(String(b[0])));

        if (sortedGroups.length === 0) return [];

        const combined = [];
        if (expMode === 'weighted') {
            const totalAvailable = sortedGroups.reduce((sum, [, list]) => sum + list.length, 0);
            const target = Math.min(weightedLimit, totalAvailable);
            if (target <= 0) return [];

            if (target <= sortedGroups.length) {
                sortedGroups.slice(0, target).forEach(([, deckNewCards]) => {
                    const picked = shuffleArrayInPlace([...deckNewCards]).slice(0, 1);
                    combined.push(...picked);
                });
            } else {
                const buckets = sortedGroups.map(([deckKey, list]) => ({
                    deckKey,
                    cards: list,
                    weight: list.length,
                    alloc: 1
                }));
                let remaining = target - buckets.length;

                while (remaining > 0) {
                    const expandable = buckets.filter(b => b.alloc < b.cards.length);
                    if (expandable.length === 0) break;

                    const weightSum = expandable.reduce((sum, b) => sum + b.weight, 0);
                    const baseRemaining = remaining;
                    let addedThisPass = 0;

                    const remainders = expandable.map(b => {
                        const exactShare = (baseRemaining * b.weight) / weightSum;
                        const capLeft = b.cards.length - b.alloc;
                        const floorTake = Math.min(capLeft, Math.floor(exactShare));
                        b.alloc += floorTake;
                        addedThisPass += floorTake;
                        return {
                            bucket: b,
                            frac: exactShare - Math.floor(exactShare)
                        };
                    });

                    remaining -= addedThisPass;
                    if (remaining > 0) {
                        remainders.sort((a, b) => (b.frac - a.frac) || (b.bucket.weight - a.bucket.weight));
                        let progressed = false;
                        for (const item of remainders) {
                            if (remaining <= 0) break;
                            if (item.bucket.alloc < item.bucket.cards.length) {
                                item.bucket.alloc += 1;
                                remaining -= 1;
                                progressed = true;
                            }
                        }
                        if (!progressed) break;
                    }
                }

                buckets.forEach(b => {
                    const picked = shuffleArrayInPlace([...b.cards]).slice(0, b.alloc);
                    combined.push(...picked);
                });
            }
        } else {
            const rankedDecks = sortedGroups.slice(0, dbCount);
            rankedDecks.forEach(([, deckNewCards]) => {
                const picked = shuffleArrayInPlace([...deckNewCards]).slice(0, cardsPerDb);
                combined.push(...picked);
            });
        }

        return shuffleArrayInPlace(combined);
    }

    async function regenerateSpecialModeForToday(modeKey, selectorArgs = []) {
        if (!currentUser) return [];
        const cfg = SPECIAL_MODES[modeKey];
        const todayStr = getLocalDate();
        const excludedSet = new Set(getEffectiveExploringExcludedDecks());

        for (const deck of availableDecks) {
            if (excludedSet.has(deck.id)) continue;
            if (deck.file && deck.file !== 'personal') {
                await importDeckForUserIfNeeded(deck);
            }
        }

        const allCards = await fetchAllUserFlashcardsPaginated('id,deck_key,question,answer,level,score,next_review,pass_streak,new_consecutive');
        const selectedCards = modeKey === 'daily'
            ? selectDailyChallengeCards(allCards, todayStr, ...selectorArgs)
            : selectExploringNewCards(allCards, todayStr, ...selectorArgs);

        if (selectedCards.length === 0) {
            await supabase.from(cfg.table).delete().eq('user_id', currentUser.id);
            cfg.setState(null);
        } else {
            const freshState = {
                date: todayStr,
                selectedIds: selectedCards.map(c => c.id),
                completedIds: []
            };
            await queueSpecialStateSave(modeKey, { ...freshState });
            cfg.setState(freshState);
        }

        renderDeckList();

        if (cfg.isActive()) {
            combinedDueQueue = shuffleArrayInPlace([...selectedCards]);
            recentCardTracker = [];
            chunkInitialCount = selectedCards.length;
            globalTotalCards = selectedCards.length;
            globalTotalDue = selectedCards.length;
            updateBoard();
            nextCard();
        }
        return selectedCards;
    }

    function regenerateDailyChallengeForToday(targetTotal) {
        return regenerateSpecialModeForToday('daily', [targetTotal]);
    }

    function regenerateExploringNewForToday(dbCount, cardsPerDb) {
        return regenerateSpecialModeForToday('exploring', [dbCount, cardsPerDb]);
    }

    async function startSpecialChallengeSession(modeKey) {
        if (!currentUser) return;
        const cfg = SPECIAL_MODES[modeKey];

        startLearningBtn.disabled = true;
        updateMessage(`Preparing ${cfg.label}...`, 'info-message');
        setCloudStatus(`Preparing ${cfg.label}...`, 'info-message');

        try {
            await fetchUserSettings();
            const existingState = await fetchSpecialState(modeKey, true);
            const todayStr = getLocalDate();

            let queueCards = [];
            let activeState = existingState;
            let hasValidSameDay = !!(activeState && activeState.date === todayStr && activeState.selectedIds.length > 0);

            if (hasValidSameDay) {
                const { data: rows, error } = await supabase
                    .from('user_flashcards')
                    .select('id,deck_key,question,answer,level,score,next_review,pass_streak,new_consecutive')
                    .eq('user_id', currentUser.id)
                    .in('id', activeState.selectedIds);
                if (error) throw error;

                const rowMap = new Map((rows || []).map(r => [r.id, {
                    ...r,
                    level: Number(r.level) || 0,
                    score: Number(r.score) || 0,
                    pass_streak: Number(r.pass_streak) || 0,
                    new_consecutive: Number(r.new_consecutive) || 0
                }]));

                const validSelectedIds = activeState.selectedIds.filter(id => rowMap.has(id));
                const validCompletedIds = activeState.completedIds.filter(id => rowMap.has(id));

                if (validSelectedIds.length === 0) {
                    hasValidSameDay = false;
                } else {
                    if (validSelectedIds.length !== activeState.selectedIds.length ||
                        validCompletedIds.length !== activeState.completedIds.length) {
                        activeState = {
                            date: todayStr,
                            selectedIds: validSelectedIds,
                            completedIds: validCompletedIds
                        };
                        await queueSpecialStateSave(modeKey, { ...activeState });
                    }
                    const completedSet = new Set(activeState.completedIds);
                    queueCards = activeState.selectedIds
                        .filter(id => !completedSet.has(id) && rowMap.has(id))
                        .map(id => rowMap.get(id));
                }
            }

            if (!hasValidSameDay) {
                const excludedSet = new Set(getEffectiveExploringExcludedDecks());
                for (const deck of availableDecks) {
                    if (excludedSet.has(deck.id)) continue;
                    if (deck.file && deck.file !== 'personal') {
                        await importDeckForUserIfNeeded(deck);
                    }
                }

                const allCards = await fetchAllUserFlashcardsPaginated('id,deck_key,question,answer,level,score,next_review,pass_streak,new_consecutive');
                const selectedCards = modeKey === 'daily'
                    ? selectDailyChallengeCards(allCards, todayStr)
                    : selectExploringNewCards(allCards, todayStr);

                if (selectedCards.length === 0) {
                    updateMessage(cfg.emptyMsg, 'info-message');
                    setCloudStatus(cfg.emptyCloud, 'info-message');
                    startLearningBtn.disabled = false;
                    return;
                }

                activeState = {
                    date: todayStr,
                    selectedIds: selectedCards.map(c => c.id),
                    completedIds: []
                };
                await queueSpecialStateSave(modeKey, { ...activeState });
                queueCards = selectedCards;
            }

            cfg.setState(activeState);
            await computeObservationSnapshotAndDecks();

            modalDeckSelect.innerHTML = '';
            const realDecks = availableDecks.filter(d => d.file === 'personal');
            (realDecks.length > 0 ? realDecks : availableDecks).forEach(deck => {
                const opt = document.createElement('option');
                opt.value = deck.id;
                opt.textContent = deck.name;
                modalDeckSelect.appendChild(opt);
            });

            isDailyChallengeActive = (modeKey === 'daily');
            isExploringNewActive = (modeKey === 'exploring');
            selectedDecks = [];
            combinedDueQueue = shuffleArrayInPlace(queueCards);
            recentCardTracker = [];
            chunkInitialCount = activeState.selectedIds.length;
            globalTotalCards = activeState.selectedIds.length;
            globalTotalDue = combinedDueQueue.length;

            if (combinedDueQueue.length === 0) {
                setCloudStatus(cfg.completeText, 'success-message');
            } else {
                setCloudStatus(`${cfg.label} active (${combinedDueQueue.length} remaining today).`, 'success-message');
            }

            updateBoard();
            updateMessage('', '');
            setupPage.style.display = 'none';
            playerPage.style.display = 'block';
            document.body.classList.add('player-active');
            nextCard();
        } catch (error) {
            updateMessage(`Failed to initialize ${cfg.label}: ${error.message}`, 'error-message');
            setCloudStatus(`${cfg.label} Error: ${error.message}`, 'error-message');
            startLearningBtn.disabled = false;
        }
    }

    async function initializeCombinedSession() {
        if (!currentUser) return;

        isDailyChallengeActive = false;
        isExploringNewActive = false;
        const checkboxes = deckListContainer.querySelectorAll('input[type="checkbox"]:checked');
        const checkedValues = Array.from(checkboxes).map(chk => chk.value);
        if (checkedValues.includes(DAILY_CHALLENGE_ID)) {
            await startSpecialChallengeSession('daily');
            return;
        }
        if (checkedValues.includes(EXPLORING_NEW_ID)) {
            await startSpecialChallengeSession('exploring');
            return;
        }

        selectedDecks = Array.from(checkboxes).map(chk => {
            const limitInput = document.getElementById(`limit-${chk.value}`);
            const parsedLimit = parseInt(limitInput.value, 10);
            return {
                id: chk.value,
                name: chk.dataset.name,
                file: chk.dataset.file,
                hardWordsLimit: (!Number.isNaN(parsedLimit) && parsedLimit >= 5) ? parsedLimit : 5
            };
        });

        if (selectedDecks.length === 0) return;

        startLearningBtn.disabled = true;
        updateMessage('Preparing databases...', 'info-message');
        setCloudStatus('Preparing databases...', 'info-message');

        try {
            // Ensure latest Supabase settings are active for this session
            await fetchUserSettings();

            for (const deck of selectedDecks) {
                await importDeckForUserIfNeeded(deck);
            }

            await computeObservationSnapshotAndDecks();
            await buildNextChunk();

            updateMessage('', '');
            setupPage.style.display = 'none';
            playerPage.style.display = 'block';
            document.body.classList.add('player-active');
            drawFlashcard();
        } catch (error) {
            updateMessage(`Failed to initialize: ${error.message}`, 'error-message');
            setCloudStatus(`Init Failed: ${error.message}`, 'error-message');
            startLearningBtn.disabled = false;
        }
    }

    async function buildNextChunk() {
        if (pendingSaves.length > 0) {
            setCloudStatus('Waiting for pending saves to finish...', 'info-message');
            await Promise.all(pendingSaves);
        }

        setCloudStatus('Generating new chunks...', 'info-message');

        let tempDueQueue = [];
        let tempTotalCards = 0;
        let tempTotalDue = 0;
        const deckChunks = [];

        modalDeckSelect.innerHTML = '';
        const todayStr = getLocalDate();

        try {
            for (const deck of selectedDecks) {
                const opt = document.createElement('option');
                opt.value = deck.id;
                opt.textContent = deck.name;
                modalDeckSelect.appendChild(opt);

                const { count: totalCount, error: err1 } = await supabase.from('user_flashcards')
                    .select('id', { count: 'exact', head: true })
                    .eq('user_id', currentUser.id)
                    .eq('deck_key', deck.id);
                if (err1) throw err1;
                tempTotalCards += (totalCount || 0);

                const { count: dueCount, error: err2 } = await supabase.from('user_flashcards')
                    .select('id', { count: 'exact', head: true })
                    .eq('user_id', currentUser.id)
                    .eq('deck_key', deck.id)
                    .lte('next_review', todayStr);
                if (err2) throw err2;
                tempTotalDue += (dueCount || 0);

                const dueCards = [];
                const fetchLimit = 1000;
                let fetchOffset = 0;
                let hasMore = true;

                while (hasMore) {
                    const { data: pageCards, error: err3 } = await supabase.from('user_flashcards')
                        .select('id,deck_key,question,answer,level,score,next_review,pass_streak,new_consecutive')
                        .eq('user_id', currentUser.id)
                        .eq('deck_key', deck.id)
                        .lte('next_review', todayStr)
                        .order('next_review', { ascending: true })
                        .range(fetchOffset, fetchOffset + fetchLimit - 1);

                    if (err3) throw err3;
                    if (pageCards && pageCards.length > 0) {
                        dueCards.push(...pageCards);
                        fetchOffset += fetchLimit;
                        if (pageCards.length < fetchLimit) hasMore = false;
                    } else {
                        hasMore = false;
                    }
                }

                if (dueCards.length > 0) {
                    const formattedCards = dueCards.map(c => ({
                        ...c,
                        level: Number(c.level) || 0,
                        score: Number(c.score) || 0,
                        pass_streak: Number(c.pass_streak) || 0,
                        new_consecutive: Number(c.new_consecutive) || 0
                    }));
                    const chunk = generateChunkForDeck(formattedCards, deck.hardWordsLimit);
                    deckChunks.push(chunk);
                }
            }

            const merged = [];
            const maxLength = deckChunks.reduce((max, chunk) => Math.max(max, chunk.length), 0);
            for (let i = 0; i < maxLength; i++) {
                for (const chunk of deckChunks) {
                    if (chunk[i]) {
                        merged.push(chunk[i]);
                    }
                }
            }
            tempDueQueue = merged;

            combinedDueQueue = tempDueQueue;
            chunkInitialCount = tempDueQueue.length;
            globalTotalCards = tempTotalCards;
            globalTotalDue = tempTotalDue;

            recentCardTracker = [];
            hasUnsavedChanges = false;
            updateBoard();
            nextCard();
            setCloudStatus(`Ready. Active session (Winning Streak: ${userSettings.winning_streak}).`, 'success-message');
        } catch (error) {
            console.error('Chunk Build Error:', error);
            throw error;
        }
    }

    startLearningBtn.addEventListener('click', () => {
        const checkboxes = deckListContainer.querySelectorAll('input[type="checkbox"]:checked');
        if (checkboxes.length === 0) return;
        initializeCombinedSession();
    });

    function openNextChunkModal() {
        if (!currentUser || selectedDecks.length === 0) return;
        nextChunkDeckList.innerHTML = '';

        selectedDecks.forEach(deck => {
            const row = document.createElement('div');
            row.className = 'deck-card';
            row.style.cursor = 'default';

            const leftWrap = document.createElement('div');
            leftWrap.className = 'deck-card-left';

            const titleInline = document.createElement('div');
            titleInline.className = 'deck-title-inline';

            const titleSpan = document.createElement('span');
            titleSpan.className = 'deck-card-title';
            titleSpan.textContent = deck.name;
            titleInline.appendChild(titleSpan);

            const hintBadge = document.createElement('span');
            hintBadge.className = 'deck-badge badge-neutral';
            const initialLimit = (!Number.isNaN(Number(deck.hardWordsLimit)) && Number(deck.hardWordsLimit) >= 5)
                ? Number(deck.hardWordsLimit)
                : 5;
            hintBadge.textContent = `~${estimateChunkSize(initialLimit)} cards/chunk`;
            titleInline.appendChild(hintBadge);

            leftWrap.appendChild(titleInline);

            const limitInput = document.createElement('input');
            limitInput.type = 'number';
            limitInput.className = 'deck-limit-input';
            limitInput.id = `next-limit-${deck.id}`;
            limitInput.value = String(initialLimit);
            limitInput.min = '5';
            limitInput.max = '200';
            limitInput.title = `Hard Limit (~${estimateChunkSize(initialLimit)} cards/chunk)`;
            limitInput.setAttribute('aria-label', `Hard Limit for ${deck.name}`);

            limitInput.addEventListener('input', () => {
                const raw = parseInt(limitInput.value, 10);
                const previewVal = (!Number.isNaN(raw) && raw >= 5) ? Math.min(200, raw) : 5;
                const estChunk = estimateChunkSize(previewVal);
                hintBadge.textContent = `~${estChunk} cards/chunk`;
                limitInput.title = `Hard Limit (~${estChunk} cards/chunk)`;
            });

            limitInput.addEventListener('change', (e) => {
                let val = parseInt(e.target.value, 10);
                if (Number.isNaN(val) || val < 5) val = 5;
                if (val > 200) val = 200;
                e.target.value = val;
                const estChunk = estimateChunkSize(val);
                hintBadge.textContent = `~${estChunk} cards/chunk`;
                limitInput.title = `Hard Limit (~${estChunk} cards/chunk)`;
            });

            row.appendChild(leftWrap);
            row.appendChild(limitInput);
            nextChunkDeckList.appendChild(row);
        });

        nextChunkModal.style.display = 'flex';
    }

    function closeNextChunkModal() {
        nextChunkModal.style.display = 'none';
    }

    btnNextChunkClose.addEventListener('click', closeNextChunkModal);
    btnNextChunkCancel.addEventListener('click', closeNextChunkModal);

    btnNextChunkConfirm.addEventListener('click', async () => {
        if (!currentUser || selectedDecks.length === 0) return;

        selectedDecks.forEach(deck => {
            const inputEl = document.getElementById(`next-limit-${deck.id}`);
            let val = inputEl ? parseInt(inputEl.value, 10) : deck.hardWordsLimit;
            if (Number.isNaN(val) || val < 5) val = 5;
            if (val > 200) val = 200;
            deck.hardWordsLimit = val;
            localStorage.setItem(`sfp_limit_${deck.id}`, val);

            const setupLimitEl = document.getElementById(`limit-${deck.id}`);
            if (setupLimitEl) {
                setupLimitEl.value = val;
                const hint = `Hard Limit (~${estimateChunkSize(val)} cards/chunk)`;
                setupLimitEl.title = hint;
                setupLimitEl.setAttribute('aria-label', hint);
            }
        });

        closeNextChunkModal();
        loadMoreBtn.style.display = 'none';
        try {
            await buildNextChunk();
        } catch (e) {
            setCloudStatus(`Failed to load chunk: ${e.message}`, 'error-message');
            loadMoreBtn.style.display = 'inline-flex';
        }
    });

    loadMoreBtn.addEventListener('click', () => {
        openNextChunkModal();
    });

    backBtn.addEventListener('click', async () => {
        isDailyChallengeActive = false;
        isExploringNewActive = false;
        document.body.classList.remove('player-active');
        playerPage.style.display = 'none';
        setupPage.style.display = 'block';
        updateStartButton();
        if (pendingSaves.length > 0) {
            await Promise.allSettled(pendingSaves);
        }
        await Promise.allSettled([observationSyncChain, dailyChallengeSyncChain, exploringNewSyncChain]);
        fetchUserDecks();
        if (!observationState || observationState.date !== getLocalDate()) {
            syncTodayObservationSnapshotQuietly();
        }
    });

    async function saveCardToCloud(card, quiet = false) {
        if (!currentUser || !card.deck_key || !card) return false;
        if (!card.id) card.id = crypto.randomUUID();
        const { error } = await supabase.from('user_flashcards')
            .upsert(cardToCloudRow(card), { onConflict: 'id' });
        if (error) {
            hasUnsavedChanges = true;
            if (!quiet) setCloudStatus(`Save failed: ${error.message}`, 'error-message');
            throw error;
        }
        hasUnsavedChanges = false;
        if (!quiet) setCloudStatus('Changes saved to cloud.', 'success-message');
        return true;
    }

    syncBtn.addEventListener('click', async () => {
        if (pendingSaves.length > 0) {
            syncBtn.disabled = true;
            const labelSpan = syncBtn.querySelector('span');
            if (labelSpan) labelSpan.textContent = 'Saving...';
            try {
                await Promise.all(pendingSaves);
                setCloudStatus('All pending changes saved to cloud.', 'success-message');
                syncTodayObservationSnapshotQuietly();
            } catch (e) {
                setCloudStatus('Error during cloud save.', 'error-message');
            } finally {
                syncBtn.disabled = false;
                if (labelSpan) labelSpan.textContent = 'Save to Cloud';
            }
        } else {
            setCloudStatus('No unsaved changes.', 'info-message');
        }
    });

    function parseModalText(text) {
        if (!text || !text.trim()) return null;
        const parts = text.split(/\s*>\s*/);
        if (parts.length < 2) return null;
        const q = parts[0].trim();
        const a = parts.slice(1).join(' > ').trim();
        if (!q || !a) return null;
        return { question: q, answer: a };
    }

    function populateModalDeckSelect(decksList) {
        modalDeckSelect.innerHTML = '';
        (decksList || []).forEach(deck => {
            const opt = document.createElement('option');
            opt.value = deck.id;
            opt.textContent = deck.name;
            modalDeckSelect.appendChild(opt);
        });
    }

    function openModal(mode, text = '') {
        modalMode = mode;
        btnModalSave.disabled = false;

        if (mode === 'move') {
            if (!currentItem) return;
            const destinationDecks = availableDecks
                .filter(d => d.id !== currentItem.deck_key)
                .sort((a, b) => String(a.name).localeCompare(String(b.name)));
            if (destinationDecks.length === 0) {
                showToast('No other database available to move this card into.', 'error');
                return;
            }
            modalTitle.textContent = 'Move GK';
            if (modalDeckSelectLabel) modalDeckSelectLabel.textContent = 'Select Destination Database';
            populateModalDeckSelect(destinationDecks);
            modalDeckSelectContainer.style.display = 'block';
            modalInput.style.display = 'none';
            if (moveCardPreview) {
                moveCardPreview.textContent = currentItem.question || '';
                moveCardPreview.style.display = 'block';
            }
            btnModalSave.textContent = 'OK';
            gkModal.style.display = 'flex';
            modalDeckSelect.focus();
            return;
        }

        if (moveCardPreview) moveCardPreview.style.display = 'none';
        modalInput.style.display = 'block';
        btnModalSave.textContent = 'Save';
        modalTitle.textContent = mode === 'add' ? 'Add New GK' : 'Edit GK';
        modalInput.value = text;
        if (modalDeckSelectLabel) modalDeckSelectLabel.textContent = 'Select Target Database';

        if (mode === 'add') {
            const addDecks = isSpecialChallengeActive()
                ? (availableDecks.filter(d => d.file === 'personal').length > 0
                    ? availableDecks.filter(d => d.file === 'personal')
                    : availableDecks)
                : selectedDecks;
            const prevDeckId = modalDeckSelect.value;
            populateModalDeckSelect(addDecks);
            if (prevDeckId && addDecks.some(d => d.id === prevDeckId)) {
                modalDeckSelect.value = prevDeckId;
            }
        }

        modalDeckSelectContainer.style.display = mode === 'add' ? 'block' : 'none';
        gkModal.style.display = 'flex';
        modalInput.focus();

        if (mode === 'edit') {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const theme = getThemeColors();
            ctx.fillStyle = theme.cardBg;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
    }

    addGkBtn.addEventListener('click', () => openModal('add'));
    if (moveGkBtn) {
        moveGkBtn.addEventListener('click', () => {
            if (!currentItem) return;
            openModal('move');
        });
    }
    editGkBtn.addEventListener('click', () => {
        if (!currentItem) return;
        openModal('edit', `${currentItem.question} > ${currentItem.answer}`);
    });

    btnModalCancel.addEventListener('click', () => {
        gkModal.style.display = 'none';
        if (modalMode === 'edit') drawFlashcard();
    });

    btnModalSave.addEventListener('click', async () => {
        if (modalMode === 'move') {
            if (!currentUser || !currentItem) return;
            const targetDeckKey = modalDeckSelect.value;
            const destDeck = availableDecks.find(d => d.id === targetDeckKey);
            if (!destDeck || targetDeckKey === currentItem.deck_key) {
                showToast('Please select a valid destination database.', 'error');
                return;
            }

            btnModalSave.disabled = true;
            btnModalSave.textContent = 'Moving...';
            try {
                if (pendingSaves.length > 0) {
                    await Promise.allSettled(pendingSaves);
                }
                await importDeckForUserIfNeeded(destDeck);

                const movingCard = currentItem;
                const { error } = await supabase
                    .from('user_flashcards')
                    .update({
                        deck_key: destDeck.id,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', movingCard.id)
                    .eq('user_id', currentUser.id);

                if (error) throw error;

                movingCard.deck_key = destDeck.id;
                const staysInCurrentSession = isSpecialChallengeActive() || selectedDecks.some(d => d.id === destDeck.id);

                if (staysInCurrentSession) {
                    drawFlashcard();
                } else {
                    const todayStr = getLocalDate();
                    const wasDueToday = (movingCard.next_review || todayStr) <= todayStr;
                    combinedDueQueue = combinedDueQueue.filter(c => c.id !== movingCard.id);
                    globalTotalCards = Math.max(0, globalTotalCards - 1);
                    if (wasDueToday) {
                        globalTotalDue = Math.max(0, globalTotalDue - 1);
                    }
                    updateBoard();
                    nextCard();
                }

                gkModal.style.display = 'none';
                setCloudStatus(`Moved card to "${destDeck.name}".`, 'success-message');
                showToast(`Card moved to "${destDeck.name}".`, 'success');
            } catch (err) {
                showToast(`Move failed: ${err.message}`, 'error');
            } finally {
                btnModalSave.disabled = false;
                btnModalSave.textContent = 'OK';
            }
            return;
        }

        const parsedData = parseModalText(modalInput.value);
        if (!parsedData) {
            showToast("Invalid format or empty input. Use 'Question > Answer' format.", 'error');
            return;
        }

        if (modalMode === 'add') {
            const todayStr = getLocalDate();
            const targetDeckKey = modalDeckSelect.value;
            const newCard = {
                id: crypto.randomUUID(),
                deck_key: targetDeckKey,
                question: parsedData.question,
                answer: parsedData.answer,
                level: 0,
                score: 0,
                next_review: todayStr,
                pass_streak: 0,
                new_consecutive: 0
            };

            const savePromise = saveCardToCloud(newCard, true);
            pendingSaves.push(savePromise);
            savePromise.finally(() => {
                pendingSaves = pendingSaves.filter(p => p !== savePromise);
            });

            combinedDueQueue.push(newCard);
            chunkInitialCount++;
            globalTotalCards++;
            globalTotalDue++;
            updateBoard();
            if (observationState && observationState.date === todayStr) {
                observationState.mainCount += 1;
                observationState.dueCount += 1;
            }
            pushObservationRowDirect();

            if (combinedDueQueue.length === 1 && !currentItem) {
                nextCard();
            }
        } else if (modalMode === 'edit') {
            currentItem.question = parsedData.question;
            currentItem.answer = parsedData.answer;
            const savePromise = saveCardToCloud(currentItem, true);
            pendingSaves.push(savePromise);
            savePromise.finally(() => {
                pendingSaves = pendingSaves.filter(p => p !== savePromise);
            });
            drawFlashcard();
        }
        gkModal.style.display = 'none';
    });

    function calculateSRS(currentLevel, rating) {
        let newLevel = currentLevel;
        if (rating === 'fail') newLevel = 0;
        else if (rating === 'pass') newLevel = currentLevel + 1;

        let addDays = 0;
        if (newLevel === 0) addDays = 0;
        else if (newLevel === 1) addDays = userSettings.level_1_days;
        else if (newLevel === 2) addDays = userSettings.level_2_days;
        else if (newLevel === 3) addDays = userSettings.level_3_days;
        else if (newLevel === 4) addDays = userSettings.level_4_days;
        else if (newLevel === 5) addDays = userSettings.level_5_days;
        else addDays = userSettings.level_6_days;

        const nextDate = new Date();
        nextDate.setDate(nextDate.getDate() + addDays);
        return { level: newLevel, next_review: getLocalDate(nextDate) };
    }

    async function handleFeedback(rating) {
        if (!currentItem) return;

        hasUnsavedChanges = true;

        if (currentItem.pass_streak === undefined) currentItem.pass_streak = 0;
        if (currentItem.new_consecutive === undefined) currentItem.new_consecutive = 0;

        const isRapidPass = (rating === 'rapid_pass');
        const isPassed = (rating === 'pass' || isRapidPass);
        const isFailed = (rating === 'fail');

        const processedItem = combinedDueQueue.shift();
        const isNewCard = (currentItem.level === 0 && currentItem.score === 0);

        const S = isNewCard ? getEffectiveNewStreak() : getEffectiveWinningStreak();
        const todayStrAtStart = getLocalDate();
        const wasDueToday = (currentItem.next_review || todayStrAtStart) <= todayStrAtStart;
        const wasDueOld = wasDueToday && !isNewCard;
        let dueReduced = false;
        let passedNextReview = '';

        if (isNewCard) {
            if (isPassed) {
                if (isRapidPass) {
                    currentItem.score += 1;
                    const srsResult = calculateSRS(currentItem.level, 'pass');
                    currentItem.level = srsResult.level;
                    currentItem.next_review = srsResult.next_review;
                    currentItem.new_consecutive = 0;
                    globalTotalDue = Math.max(0, globalTotalDue - 1);
                    dueReduced = true;
                    passedNextReview = srsResult.next_review;
                } else {
                    currentItem.new_consecutive++;
                    if (currentItem.new_consecutive >= S) {
                        currentItem.score += 1;
                        const srsResult = calculateSRS(currentItem.level, 'pass');
                        currentItem.level = srsResult.level;
                        currentItem.next_review = srsResult.next_review;
                        currentItem.new_consecutive = 0;
                        globalTotalDue = Math.max(0, globalTotalDue - 1);
                        dueReduced = true;
                        passedNextReview = srsResult.next_review;
                    } else {
                        const randS = Math.floor(Math.random() * S) + 1;
                        const insertIndex = Math.min(7 + (2 * randS), combinedDueQueue.length);
                        combinedDueQueue.splice(insertIndex, 0, processedItem);
                    }
                }
            } else if (isFailed) {
                currentItem.new_consecutive = 0;
                const srsResult = calculateSRS(currentItem.level, rating);
                currentItem.level = srsResult.level;
                currentItem.next_review = srsResult.next_review;
                const minWait = 4 + S;
                const maxWait = 6 + (2 * S);
                let insertIndex = Math.floor(Math.random() * (maxWait - minWait + 1)) + minWait;
                insertIndex = Math.min(insertIndex, combinedDueQueue.length);
                combinedDueQueue.splice(insertIndex, 0, processedItem);
            }
        } else {
            let points = 0;
            if (rating === 'fail') {
                points = (currentItem.level === 0) ? -1 : -2;
            }
            if (rating === 'pass') points = 1;

            if (isPassed) {
                if (currentItem.level === 0) {
                    currentItem.pass_streak++;
                    if (currentItem.pass_streak >= S) {
                        currentItem.score += points;
                        const srsResult = calculateSRS(currentItem.level, rating);
                        currentItem.level = srsResult.level;
                        currentItem.next_review = srsResult.next_review;
                        currentItem.pass_streak = 0;
                        globalTotalDue = Math.max(0, globalTotalDue - 1);
                        dueReduced = true;
                        passedNextReview = srsResult.next_review;
                    } else {
                        const randS = Math.floor(Math.random() * S) + 1;
                        const insertIndex = Math.min(7 + (2 * randS), combinedDueQueue.length);
                        combinedDueQueue.splice(insertIndex, 0, processedItem);
                    }
                } else {
                    currentItem.score += points;
                    const srsResult = calculateSRS(currentItem.level, rating);
                    currentItem.level = srsResult.level;
                    currentItem.next_review = srsResult.next_review;
                    currentItem.pass_streak = 0;
                    globalTotalDue = Math.max(0, globalTotalDue - 1);
                    dueReduced = true;
                    passedNextReview = srsResult.next_review;
                }
            } else if (isFailed) {
                currentItem.score += points;
                currentItem.pass_streak = 0;
                const srsResult = calculateSRS(currentItem.level, rating);
                currentItem.level = srsResult.level;
                currentItem.next_review = srsResult.next_review;
                const minWait = 4 + S;
                const maxWait = 6 + (2 * S);
                let insertIndex = Math.floor(Math.random() * (maxWait - minWait + 1)) + minWait;
                insertIndex = Math.min(insertIndex, combinedDueQueue.length);
                combinedDueQueue.splice(insertIndex, 0, processedItem);
            }
        }

        updateBoard();
        const changedCard = currentItem;
        nextCard();

        const todayStr = getLocalDate();
        const nowDueToday = (changedCard.next_review || todayStr) <= todayStr;
        const nowIsNew = (changedCard.level === 0 && changedCard.score === 0);
        const nowDueOld = nowDueToday && !nowIsNew;
        const dueDelta = (nowDueToday ? 1 : 0) - (wasDueToday ? 1 : 0);
        const dueOldDelta = (nowDueOld ? 1 : 0) - (wasDueOld ? 1 : 0);

        const savePromise = saveCardToCloud(changedCard, true);
        pendingSaves.push(savePromise);
        if (dueReduced || dueDelta !== 0 || dueOldDelta !== 0) {
            if (observationState && observationState.date === todayStr) {
                if (dueDelta !== 0) {
                    observationState.dueCount = Math.max(0, observationState.dueCount + dueDelta);
                }
                if (dueOldDelta !== 0) {
                    observationState.dueOldCount = Math.max(0, (observationState.dueOldCount || 0) + dueOldDelta);
                }
                if (dueReduced) {
                    observationState.passedCount += 1;
                }
            }
            pushObservationRowDirect(dueReduced ? 1 : 0);
        }

        if (dueReduced) {
            Object.keys(SPECIAL_MODES).forEach(modeKey => {
                const cfg = SPECIAL_MODES[modeKey];
                const stateObj = cfg.getState();
                if (stateObj && stateObj.date === todayStr) {
                    if (stateObj.selectedIds.includes(changedCard.id) &&
                        !stateObj.completedIds.includes(changedCard.id)) {
                        stateObj.completedIds.push(changedCard.id);
                        const saveModePromise = queueSpecialStateSave(modeKey, {
                            date: stateObj.date,
                            selectedIds: [...stateObj.selectedIds],
                            completedIds: [...stateObj.completedIds]
                        }).catch(err => {
                            console.warn(`${cfg.label} progress save warning:`, err);
                        });
                        pendingSaves.push(saveModePromise);
                        saveModePromise.finally(() => {
                            pendingSaves = pendingSaves.filter(p => p !== saveModePromise);
                        });
                    }
                }
            });
        }
        try {
            await savePromise;
        } catch (e) {
            console.error('Save failed for card', e);
        } finally {
            pendingSaves = pendingSaves.filter(p => p !== savePromise);
        }
    }

    deleteBtn.addEventListener('click', async () => {
        if (!currentItem) return;
        const isConfirmed = await showConfirm(
            'Delete Flashcard',
            `Are you sure you want to permanently delete this card?\n\n"${currentItem.question}"`,
            'Delete',
            true
        );
        if (isConfirmed) {
            const todayStr = getLocalDate();
            const deletedId = currentItem.id;
            const wasDueToday = (currentItem.next_review || todayStr) <= todayStr;
            const wasNewCard = (Number(currentItem.level) === 0 && Number(currentItem.score) === 0);
            const { error } = await supabase.from('user_flashcards').delete()
                .eq('id', deletedId).eq('user_id', currentUser.id).eq('deck_key', currentItem.deck_key);
            if (error) {
                setCloudStatus(`Delete failed: ${error.message}`, 'error-message');
                return;
            }
            combinedDueQueue = combinedDueQueue.filter(c => c.id !== deletedId);
            globalTotalCards = Math.max(0, globalTotalCards - 1);
            if (wasDueToday || isSpecialChallengeActive()) {
                globalTotalDue = Math.max(0, globalTotalDue - 1);
            }
            Object.keys(SPECIAL_MODES).forEach(modeKey => {
                const cfg = SPECIAL_MODES[modeKey];
                const stateObj = cfg.getState();
                if (stateObj && stateObj.selectedIds.includes(deletedId)) {
                    stateObj.selectedIds = stateObj.selectedIds.filter(id => id !== deletedId);
                    stateObj.completedIds = stateObj.completedIds.filter(id => id !== deletedId);
                    queueSpecialStateSave(modeKey, {
                        date: stateObj.date,
                        selectedIds: [...stateObj.selectedIds],
                        completedIds: [...stateObj.completedIds]
                    }).catch(err => {
                        console.warn(`${cfg.label} delete sync warning:`, err);
                    });
                }
            });
            updateBoard();
            nextCard();
            setCloudStatus('Card deleted from cloud.', 'success-message');
            if (observationState && observationState.date === todayStr) {
                observationState.mainCount = Math.max(0, observationState.mainCount - 1);
                if (wasDueToday) {
                    observationState.dueCount = Math.max(0, observationState.dueCount - 1);
                    if (!wasNewCard) {
                        observationState.dueOldCount = Math.max(0, (observationState.dueOldCount || 0) - 1);
                    }
                }
            }
            pushObservationRowDirect();
        }
    });

    document.getElementById('btn-fail').onclick = () => handleFeedback('fail');
    document.getElementById('btn-pass').onclick = () => handleFeedback('pass');
    if (rapidPassBtn) {
        rapidPassBtn.onclick = () => handleFeedback('rapid_pass');
    }

    function nextCard() {
        try {
            if (combinedDueQueue.length === 0) {
                currentItem = null;
                isAnswerVisible = false;
                drawFlashcard();
                mainControls.style.display = globalTotalCards > 0 ? 'flex' : 'none';
                feedbackBtns2.style.display = 'none';
                showAnswerBtn.style.display = 'none';
                deleteBtn.style.display = 'none';
                if (moveGkBtn) moveGkBtn.style.display = 'none';

                if (globalTotalCards > 0 && !isSpecialChallengeActive()) {
                    loadMoreBtn.style.display = 'inline-flex';
                }
                return;
            }

            let nextIndex = 0;
            for (let i = 0; i < combinedDueQueue.length; i++) {
                if (!recentCardTracker.includes(combinedDueQueue[i].id)) {
                    nextIndex = i;
                    break;
                }
            }

            currentItem = combinedDueQueue.splice(nextIndex, 1)[0];
            combinedDueQueue.unshift(currentItem);

            recentCardTracker.push(currentItem.id);
            if (recentCardTracker.length > 10) recentCardTracker.shift();

            showAnswerBtn.style.display = 'inline-flex';
            deleteBtn.style.display = 'inline-flex';
            if (moveGkBtn) moveGkBtn.style.display = 'inline-flex';
            loadMoreBtn.style.display = 'none';
            if (rapidPassBtn) rapidPassBtn.style.display = 'none';

            isAnswerVisible = false;
            mainControls.style.display = 'flex';
            feedbackBtns2.style.display = 'none';
            drawFlashcard();
        } catch (err) {
            console.error('Display Error:', err);
        }
    }

    showAnswerBtn.onclick = () => {
        if (!currentItem) return;
        isAnswerVisible = true;
        mainControls.style.display = 'none';
        if (rapidPassBtn) {
            const isNewCard = (currentItem.level === 0 && currentItem.score === 0);
            rapidPassBtn.style.display = isNewCard ? 'inline-flex' : 'none';
        }
        feedbackBtns2.style.display = 'flex';
        drawFlashcard();
    };

    function wrapTextAutoFit(context, text, x, centerY, maxWidth, maxHeight, baseFontSize, fontWeight, color, minFontSize = 14) {
        let fontSize = baseFontSize;
        let lines = [];
        let lineHeight = Math.round(fontSize * 1.48);

        while (fontSize >= minFontSize) {
            context.font = `${fontWeight} ${fontSize}px 'Noto Sans Bengali', 'Inter', sans-serif`;
            lineHeight = Math.round(fontSize * 1.48);
            const words = (text || '').toString().split(' ');
            lines = [];
            let currentLine = '';

            for (let i = 0; i < words.length; i++) {
                const testLine = currentLine ? (currentLine + ' ' + words[i]) : words[i];
                const metrics = context.measureText(testLine);
                if (metrics.width > maxWidth && currentLine) {
                    lines.push(currentLine);
                    currentLine = words[i];
                } else {
                    currentLine = testLine;
                }
            }
            if (currentLine) lines.push(currentLine);
            const totalHeight = lines.length * lineHeight;
            if (totalHeight <= maxHeight || fontSize <= minFontSize) break;
            fontSize -= 2;
        }

        context.font = `${fontWeight} ${fontSize}px 'Noto Sans Bengali', 'Inter', sans-serif`;
        context.fillStyle = color;
        context.textAlign = 'center';
        context.textBaseline = 'middle';

        const totalHeight = lines.length * lineHeight;
        let currentY = centerY - (totalHeight / 2) + (lineHeight / 2);

        lines.forEach(line => {
            context.fillText(line, x, currentY);
            currentY += lineHeight;
        });
    }

    function drawFlashcard() {
        updateCanvasSize();
        const theme = getThemeColors();

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = theme.cardBg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (!currentItem) {
            ctx.fillStyle = theme.q;
            ctx.font = `bold ${canvas.width > 500 ? '24px' : '20px'} 'Noto Sans Bengali', 'Inter', sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(
                globalTotalCards === 0
                    ? 'Setup Required!'
                    : isDailyChallengeActive
                        ? 'Daily Challenge complete for today!'
                        : isExploringNewActive
                            ? 'Exploring New complete for today!'
                            : 'Session chunk complete!',
                canvas.width / 2,
                canvas.height / 2
            );
            return;
        }

        ctx.fillStyle = theme.hint;
        ctx.font = "13px 'Noto Sans Bengali', 'Inter', sans-serif";
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const deckName = selectedDecks.find(d => d.id === currentItem.deck_key)?.name
            || availableDecks.find(d => d.id === currentItem.deck_key)?.name
            || 'Unknown Deck';
        const isCurNew = (currentItem.level === 0 && currentItem.score === 0);
        const activeStreak = isCurNew ? getEffectiveNewStreak() : getEffectiveWinningStreak();
        ctx.fillText(`Mode: Q -> A | Deck: ${deckName} | Streak: ${activeStreak}`, 20, 26);

        const qText = currentItem.question;
        const aText = currentItem.answer;
        const isSquare = (canvas.width === canvas.height);
        const padX = isSquare ? 35 : 45;
        const maxTextW = canvas.width - (padX * 2);

        if (!isAnswerVisible) {
            const qBaseFont = isSquare ? 24 : 26;
            const qMaxH = canvas.height - 70;
            wrapTextAutoFit(ctx, qText, canvas.width / 2, canvas.height / 2, maxTextW, qMaxH, qBaseFont, '600', theme.q, 16);
        } else {
            const dividerY = isSquare ? Math.round(canvas.height * 0.42) : Math.round(canvas.height * 0.48);
            const qCenterY = (35 + dividerY) / 2;
            const qMaxH = dividerY - 45;
            const qBaseFont = isSquare ? 21 : 23;
            wrapTextAutoFit(ctx, qText, canvas.width / 2, qCenterY, maxTextW, qMaxH, qBaseFont, '600', theme.q, 15);

            ctx.beginPath();
            ctx.moveTo(35, dividerY);
            ctx.lineTo(canvas.width - 35, dividerY);
            ctx.strokeStyle = theme.divider;
            ctx.lineWidth = 1;
            ctx.stroke();

            const aCenterY = (dividerY + canvas.height) / 2;
            const aMaxH = canvas.height - dividerY - 30;
            const aBaseFont = isSquare ? 23 : 22;
            wrapTextAutoFit(ctx, aText, canvas.width / 2, aCenterY, maxTextW, aMaxH, aBaseFont, '500', theme.a, 14);
        }
    }

    function updateBoard() {
        document.getElementById('due-count').textContent = combinedDueQueue.length;
        document.getElementById('total-due').textContent = globalTotalDue;
        document.getElementById('total-count').textContent = globalTotalCards;

        if (sessionProgressFill) {
            if (chunkInitialCount > 0) {
                const completed = Math.max(0, chunkInitialCount - combinedDueQueue.length);
                const pct = Math.min(100, Math.round((completed / chunkInitialCount) * 100));
                sessionProgressFill.style.width = `${pct}%`;
            } else {
                sessionProgressFill.style.width = combinedDueQueue.length === 0 && globalTotalCards > 0 ? '100%' : '0%';
            }
        }
    }

    function updateMessage(txt, type) {
        if (messageArea) {
            messageArea.textContent = txt;
            messageArea.className = type;
            messageArea.style.display = txt ? 'block' : 'none';
        }
    }

    document.getElementById('export-btn').onclick = async () => {
        const btn = document.getElementById('export-btn');
        const labelSpan = btn.querySelector('span');
        const decksToExport = isSpecialChallengeActive()
            ? availableDecks.filter(d => d.file === 'personal')
            : selectedDecks;
        if (decksToExport.length === 0) return;
        btn.disabled = true;
        if (labelSpan) labelSpan.textContent = 'Exporting...';

        try {
            for (const deck of decksToExport) {
                const deckCards = [];
                const fetchLimit = 1000;
                let fetchOffset = 0;
                let hasMore = true;

                while (hasMore) {
                    const { data: pageCards, error } = await supabase.from('user_flashcards')
                        .select('*')
                        .eq('user_id', currentUser.id)
                        .eq('deck_key', deck.id)
                        .order('id', { ascending: true })
                        .range(fetchOffset, fetchOffset + fetchLimit - 1);

                    if (error) throw error;
                    if (pageCards && pageCards.length > 0) {
                        deckCards.push(...pageCards);
                        fetchOffset += fetchLimit;
                        if (pageCards.length < fetchLimit) hasMore = false;
                    } else {
                        hasMore = false;
                    }
                }

                if (deckCards.length === 0) continue;

                const fileLines = deckCards.map(card =>
                    `${card.question} > ${card.answer} > ${card.level} > ${card.score} > ${card.next_review} > ${card.pass_streak || 0} > ${card.new_consecutive || 0}`
                );
                const content = fileLines.join('\n');
                const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = deck.name.replace(/\s+/g, '_') + '_backup.txt';
                a.click();
                URL.revokeObjectURL(a.href);
            }
            showToast('Backups downloaded successfully.', 'success');
        } catch (err) {
            showToast(`Export failed: ${err.message}`, 'error');
        } finally {
            btn.disabled = false;
            if (labelSpan) labelSpan.textContent = 'Download Backup';
        }
    };

    function openExportScoreModal() {
        if (!currentUser) return;
        exportScoreStatus.textContent = '';
        exportScoreDeckList.innerHTML = '';

        const homeCheckedIds = new Set(
            Array.from(deckListContainer.querySelectorAll('input[type="checkbox"]:checked')).map(c => c.value)
        );

        if (availableDecks.length === 0) {
            exportScoreDeckList.innerHTML = '<p style="margin:0; font-size:0.86rem; color:var(--text-secondary);">No databases available.</p>';
        } else {
            availableDecks.forEach(deck => {
                const label = document.createElement('label');
                label.style.display = 'flex';
                label.style.alignItems = 'center';
                label.style.gap = '8px';
                label.style.cursor = 'pointer';
                label.style.fontSize = '0.9rem';
                label.style.color = 'var(--text-primary)';

                const chk = document.createElement('input');
                chk.type = 'checkbox';
                chk.className = 'deck-checkbox';
                chk.value = deck.id;
                chk.dataset.name = deck.name;
                chk.dataset.file = deck.file;
                if (homeCheckedIds.has(deck.id)) {
                    chk.checked = true;
                }

                const textSpan = document.createElement('span');
                textSpan.textContent = deck.name;

                label.appendChild(chk);
                label.appendChild(textSpan);
                exportScoreDeckList.appendChild(label);
            });
        }

        exportScoreModal.style.display = 'flex';
    }

    function closeExportScoreModal() {
        exportScoreModal.style.display = 'none';
    }

    menuExportScoreBtn.addEventListener('click', () => {
        closeCornerMenu();
        openExportScoreModal();
    });

    async function exportAllDatabasesToTxt() {
        if (!currentUser || menuExportAllBtn.disabled) return;
        menuExportAllBtn.disabled = true;
        closeCornerMenu();
        showToast('Preparing all databases export...', 'info');

        try {
            const todayStr = getLocalDate();

            const { data: userDecks, error: deckErr } = await supabase
                .from('user_decks')
                .select('deck_key, deck_name')
                .eq('user_id', currentUser.id);
            if (deckErr) throw deckErr;

            const cloudCards = await fetchAllUserFlashcardsPaginated('id,deck_key,question,answer,level,score,next_review,pass_streak,new_consecutive');
            const cardsByDeckMap = new Map();
            cloudCards.forEach(card => {
                if (!cardsByDeckMap.has(card.deck_key)) {
                    cardsByDeckMap.set(card.deck_key, []);
                }
                cardsByDeckMap.get(card.deck_key).push(card);
            });

            let builtInCatalogue = [];
            try {
                const catRes = await fetch('./data/decks.json', { cache: 'no-store' });
                if (catRes.ok) {
                    const catJson = await catRes.json();
                    if (Array.isArray(catJson.decks)) builtInCatalogue = catJson.decks;
                }
            } catch (catErr) {
                console.warn('Built-in catalogue fetch warning during full export:', catErr);
            }

            const userDeckNameMap = new Map((userDecks || []).map(ud => [ud.deck_key, ud.deck_name]));
            const builtInIdSet = new Set(builtInCatalogue.map(bd => bd.id));
            const handledKeys = new Set();
            const exportEntries = [];

            // 1. Default / Built-in Databases (cloud copy if imported, otherwise fetched from data file)
            for (const bd of builtInCatalogue) {
                handledKeys.add(bd.id);
                const hasCloud = userDeckNameMap.has(bd.id) || cardsByDeckMap.has(bd.id);
                let cards = [];
                if (hasCloud) {
                    cards = cardsByDeckMap.get(bd.id) || [];
                } else if (bd.file) {
                    const fileRes = await fetch(bd.file, { cache: 'no-store' });
                    if (fileRes.ok) {
                        const rawText = await fileRes.text();
                        cards = parseCreationText(rawText).parsed;
                    }
                }
                exportEntries.push({
                    id: bd.id,
                    name: userDeckNameMap.get(bd.id) || bd.name,
                    typeLabel: 'Default (Built-in)',
                    cards
                });
            }

            // 2. User Personal & any additional databases stored in user_decks / user_flashcards
            const extraKeys = new Set([
                ...userDeckNameMap.keys(),
                ...cardsByDeckMap.keys()
            ]);
            const extraEntries = [];
            extraKeys.forEach(deckKey => {
                if (handledKeys.has(deckKey)) return;
                handledKeys.add(deckKey);
                const availMatch = availableDecks.find(d => d.id === deckKey);
                const name = userDeckNameMap.get(deckKey) || (availMatch && availMatch.name) || deckKey;
                const isCustom = deckKey.startsWith('custom:') || !builtInIdSet.has(deckKey);
                extraEntries.push({
                    id: deckKey,
                    name,
                    typeLabel: isCustom ? 'Personal' : 'Default (Built-in)',
                    cards: cardsByDeckMap.get(deckKey) || []
                });
            });
            extraEntries.sort((a, b) => String(a.name).localeCompare(String(b.name)));
            exportEntries.push(...extraEntries);

            if (exportEntries.length === 0) {
                showToast('No databases found to export.', 'info');
                return;
            }

            const totalCardsAll = exportEntries.reduce((sum, entry) => sum + entry.cards.length, 0);
            const banner = '#'.repeat(72);
            const divider = '='.repeat(72);

            const sections = [
                [
                    banner,
                    'FLASHCARD SRS PRO - ALL DATABASES EXPORT',
                    `Exported Date: ${todayStr}`,
                    `Total Databases: ${exportEntries.length} | Total Cards: ${totalCardsAll}`,
                    banner
                ].join('\n')
            ];

            exportEntries.forEach((entry, index) => {
                const header = [
                    divider,
                    `DATABASE [${index + 1}/${exportEntries.length}]: ${entry.name}`,
                    `Type: ${entry.typeLabel} | Key: ${entry.id} | Cards: ${entry.cards.length}`,
                    divider
                ].join('\n');

                const body = entry.cards.length > 0
                    ? entry.cards.map(card =>
                        `${card.question} > ${card.answer} > ${card.level || 0} > ${card.score || 0} > ${card.next_review || todayStr} > ${card.pass_streak || 0} > ${card.new_consecutive || 0}`
                    ).join('\n')
                    : '(No cards in this database)';

                sections.push(`${header}\n${body}`);
            });

            const content = sections.join('\n\n\n') + '\n';
            const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `flashcard_all_databases_${todayStr}.txt`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);

            showToast(`Exported ${exportEntries.length} databases (${totalCardsAll} cards) to .txt.`, 'success');
        } catch (err) {
            showToast(`Export failed: ${err.message}`, 'error');
        } finally {
            menuExportAllBtn.disabled = false;
        }
    }

    if (menuExportAllBtn) {
        menuExportAllBtn.addEventListener('click', exportAllDatabasesToTxt);
    }
    btnExportScoreCancel.addEventListener('click', closeExportScoreModal);
    btnExportScoreClose.addEventListener('click', closeExportScoreModal);

    const exportLowScoreBtn = document.getElementById('export-low-score-btn');
    if (exportLowScoreBtn) {
        exportLowScoreBtn.addEventListener('click', async () => {
            const checkboxes = exportScoreDeckList.querySelectorAll('input[type="checkbox"]:checked');
            const targetDecks = Array.from(checkboxes).map(chk => ({
                id: chk.value,
                name: chk.dataset.name,
                file: chk.dataset.file
            }));

            if (targetDecks.length === 0) {
                exportScoreStatus.textContent = 'Please select at least one database first.';
                exportScoreStatus.style.color = 'var(--btn-fail-bg)';
                return;
            }
            const value = Number(document.getElementById('export-max-score').value);
            if (Number.isNaN(value)) {
                exportScoreStatus.textContent = 'Invalid Score';
                exportScoreStatus.style.color = 'var(--btn-fail-bg)';
                return;
            }

            exportLowScoreBtn.disabled = true;
            exportScoreStatus.textContent = 'Exporting...';
            exportScoreStatus.style.color = 'var(--msg-info-text)';
            let foundAny = false;

            try {
                for (const deck of targetDecks) {
                    const matchedDeck = availableDecks.find(d => d.id === deck.id) || deck;
                    await importDeckForUserIfNeeded(matchedDeck);

                    const targetCards = [];
                    const fetchLimit = 1000;
                    let fetchOffset = 0;
                    let hasMore = true;

                    while (hasMore) {
                        const { data: pageCards, error } = await supabase.from('user_flashcards')
                            .select('question,answer')
                            .eq('user_id', currentUser.id)
                            .eq('deck_key', deck.id)
                            .lt('score', value)
                            .order('id', { ascending: true })
                            .range(fetchOffset, fetchOffset + fetchLimit - 1);

                        if (error) throw error;
                        if (pageCards && pageCards.length > 0) {
                            targetCards.push(...pageCards);
                            fetchOffset += fetchLimit;
                            if (pageCards.length < fetchLimit) hasMore = false;
                        } else {
                            hasMore = false;
                        }
                    }

                    if (targetCards.length === 0) continue;

                    foundAny = true;
                    const fileLines = targetCards.map(card => `${card.question} > ${card.answer}`);
                    const content = fileLines.join('\n');
                    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `${deck.name.replace(/\s+/g, '_')}_scoreBelow${value}.txt`;
                    a.click();
                    URL.revokeObjectURL(a.href);
                }
                if (!foundAny) {
                    exportScoreStatus.textContent = `No cards found with score below ${value} in the selected databases.`;
                    exportScoreStatus.style.color = 'var(--text-secondary)';
                } else {
                    closeExportScoreModal();
                    showToast('Low-score cards exported successfully.', 'success');
                }
            } catch (err) {
                exportScoreStatus.textContent = `Export failed: ${err.message}`;
                exportScoreStatus.style.color = 'var(--btn-fail-bg)';
            } finally {
                exportLowScoreBtn.disabled = false;
            }
        });
    }

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            closeCornerMenu();
            if (confirmModal.style.display === 'flex') {
                btnConfirmCancel.click();
                return;
            }
            if (renameModal.style.display === 'flex') {
                btnRenameCancel.click();
                return;
            }
            if (bulkEditModal.style.display === 'flex') {
                btnBulkCancel.click();
                return;
            }
            if (gkModal.style.display === 'flex') {
                btnModalCancel.click();
                return;
            }
            if (personalDbModal.style.display === 'flex') {
                closePersonalDbModal();
                return;
            }
            if (manageDecksModal.style.display === 'flex') {
                closeManageDecksModal();
                return;
            }
            if (settingsModal.style.display === 'flex') {
                closeSettingsModal(true);
                return;
            }
            if (observationModal.style.display === 'flex') {
                closeObservationModal();
                return;
            }
            if (nextChunkModal.style.display === 'flex') {
                closeNextChunkModal();
                return;
            }
            if (exportScoreModal.style.display === 'flex') {
                closeExportScoreModal();
                return;
            }
            return;
        }

        if (playerPage.style.display !== 'block') return;
        if (isAnyModalOpen()) return;
        if (event.repeat) return;

        if (event.code === 'AltRight') {
            event.preventDefault();
            if (currentItem && !isAnswerVisible) {
                showAnswerBtn.click();
            } else if (currentItem && isAnswerVisible) {
                const failBtn = document.getElementById('btn-fail');
                if (failBtn.offsetParent !== null) failBtn.click();
            }
            return;
        }

        if (event.code === 'ControlRight') {
            event.preventDefault();
            if (!currentItem || (currentItem && !isAnswerVisible)) {
                document.getElementById('sync-btn').click();
            } else if (currentItem && isAnswerVisible) {
                const passBtn = document.getElementById('btn-pass');
                if (passBtn.offsetParent !== null) passBtn.click();
            }
            return;
        }
    });

    updateCanvasSize();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const initTheme = getThemeColors();
    ctx.fillStyle = initTheme.cardBg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
});
