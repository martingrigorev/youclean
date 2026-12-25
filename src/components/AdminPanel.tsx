import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Download,
  FolderPlus,
  KeyRound,
  Loader2,
  Search,
  Sparkles,
  Upload,
  UserPlus,
} from 'lucide-react';
import { YtEyeIcon, YtEyeOffIcon, YtPlusIcon, YtTrashIcon } from './Icons';
import { api } from '../api';
import { LANG_OPTIONS, PROJECT_DESCRIPTIONS, useI18n, type AppLang } from '../i18n';
import type {
  AdminTab,
  AppSettings,
  Category,
  Channel,
  ChannelSearchResult,
  User,
  UserRole,
} from '../types';
import { ChannelAvatar } from './ChannelAvatar';

interface AdminPanelProps {
  currentUser: User;
  categories: Category[];
  channels: Channel[];
  settings: AppSettings;
  onDataChanged: () => Promise<void>;
  onSettingsChanged: (next: AppSettings) => void;
  onNotice: (msg: string) => void;
}

export function AdminPanel({
  currentUser,
  categories,
  channels,
  settings,
  onDataChanged,
  onSettingsChanged,
  onNotice,
}: AdminPanelProps) {
  const { lang, setLang, t, translateCategoryName, formatDate, pluralChannels } = useI18n();
  const [tab, setTab] = useState<AdminTab>('channels');

  // Channels tab state
  const [directInput, setDirectInput] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<number | ''>(categories[0]?.id ?? '');
  const [addingDirect, setAddingDirect] = useState(false);
  const [channelError, setChannelError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<ChannelSearchResult[]>([]);
  const [suggestLang, setSuggestLang] = useState<AppLang>(lang);
  const [suggestingCatId, setSuggestingCatId] = useState<number | null>(null);
  const [resultsHeader, setResultsHeader] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filterListCatId, setFilterListCatId] = useState<number | 'all'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Categories tab state
  const [newCatName, setNewCatName] = useState('');
  const [catBusy, setCatBusy] = useState(false);
  const [catError, setCatError] = useState('');
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // Users tab state
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('viewer');
  const [userError, setUserError] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [resetUserId, setResetUserId] = useState<number | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  // Filters tab state
  const [blockedKeywords, setBlockedKeywords] = useState(settings.blockedKeywords);
  const [savingFilters, setSavingFilters] = useState(false);

  useEffect(() => {
    setBlockedKeywords(settings.blockedKeywords);
  }, [settings.blockedKeywords]);

  useEffect(() => {
    if (selectedCatId === '' && categories.length > 0) {
      setSelectedCatId(categories[0].id);
    }
  }, [categories, selectedCatId]);

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const res = await api.listUsers();
      setUsers(res.users);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Не удалось загрузить пользователей');
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'users') {
      loadUsers();
    }
  }, [tab]);

  const addedIds = new Set(channels.map((c) => c.channelId));

  // --- Channel handlers ---
  const handleAddDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directInput.trim()) return;
    setChannelError('');
    setAddingDirect(true);
    try {
      await api.addChannel({
        input: directInput.trim(),
        categoryId: selectedCatId === '' ? null : selectedCatId,
      });
      setDirectInput('');
      await onDataChanged();
      onNotice(t.noticeChannelAdded);
    } catch (err) {
      setChannelError(err instanceof Error ? err.message : t.feedLoadError);
    } finally {
      setAddingDirect(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setChannelError('');
    setSearching(true);
    setResultsHeader(t.searchHeader(q));
    try {
      const res = await api.searchChannels(q);
      setSearchResults(res.results);
      if (res.results.length === 0) {
        setChannelError(t.noChannelsFound);
      }
    } catch (err) {
      setChannelError(err instanceof Error ? err.message : t.noChannelsFound);
    } finally {
      setSearching(false);
    }
  };

  const handleSuggestByCategory = async (categoryId: number) => {
    setChannelError('');
    setSuggestingCatId(categoryId);
    setSelectedCatId(categoryId);
    try {
      const res = await api.suggestChannels(categoryId, suggestLang);
      setSearchResults(res.results);
      setResultsHeader(t.suggestHeader(translateCategoryName(res.categoryName), suggestLang));
      if (res.results.length === 0) {
        setChannelError(t.nothingForCategory);
      }
    } catch (err) {
      setChannelError(err instanceof Error ? err.message : t.nothingForCategory);
    } finally {
      setSuggestingCatId(null);
    }
  };

  const handleQuickAdd = async (item: ChannelSearchResult) => {
    setBusyId(item.channelId);
    setChannelError('');
    try {
      await api.addChannel({
        channelId: item.channelId,
        title: item.title,
        handle: item.handle,
        avatarUrl: item.avatarUrl,
        categoryId: selectedCatId === '' ? null : selectedCatId,
      });
      await onDataChanged();
      onNotice(`${t.noticeChannelAdded}: ${item.title}`);
    } catch (err) {
      setChannelError(err instanceof Error ? err.message : t.feedLoadError);
    } finally {
      setBusyId(null);
    }
  };

  const handleExport = () => {
    const payload = channels.map((c) => ({
      channelId: c.channelId,
      title: c.title,
      handle: c.handle,
      avatarUrl: c.avatarUrl,
      categoryName: c.categoryName,
      enabled: c.enabled,
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'youtube-clean-channels.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) {
        setChannelError(t.errJsonArray);
        return;
      }
      const res = await api.importChannels(parsed);
      await onDataChanged();
      onNotice(`${t.importBtn}: ${res.imported}`);
    } catch (err) {
      setChannelError(err instanceof Error ? err.message : t.errJsonArray);
    }
  };

  // --- Category handlers ---
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newCatName.trim().length < 2) return;
    setCatError('');
    setCatBusy(true);
    try {
      await api.createCategory(newCatName.trim());
      setNewCatName('');
      await onDataChanged();
      onNotice(t.noticeCategoryCreated);
    } catch (err) {
      setCatError(err instanceof Error ? err.message : t.feedLoadError);
    } finally {
      setCatBusy(false);
    }
  };

  const handleSaveRenameCat = async (id: number) => {
    if (editingCatName.trim().length < 2) return;
    setCatError('');
    try {
      await api.renameCategory(id, editingCatName.trim());
      setEditingCatId(null);
      await onDataChanged();
      onNotice(t.noticeCategoryRenamed);
    } catch (err) {
      setCatError(err instanceof Error ? err.message : t.feedLoadError);
    }
  };

  const handleDeleteCategory = async (id: number) => {
    try {
      await api.deleteCategory(id);
      if (selectedCatId === id) setSelectedCatId('');
      await onDataChanged();
      onNotice(t.noticeCategoryDeleted);
    } catch (err) {
      setCatError(err instanceof Error ? err.message : t.feedLoadError);
    }
  };

  // --- User handlers ---
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError('');
    setCreatingUser(true);
    try {
      await api.createUser(newUsername.trim(), newPassword, newRole);
      setNewUsername('');
      setNewPassword('');
      setNewRole('viewer');
      await loadUsers();
      onNotice(t.noticeUserCreated);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : t.feedLoadError);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleResetPassword = async (id: number) => {
    if (resetPasswordVal.length < 6) {
      setUserError(t.errMinPassword);
      return;
    }
    setUserError('');
    try {
      await api.updateUser(id, { newPassword: resetPasswordVal });
      setResetUserId(null);
      setResetPasswordVal('');
      onNotice(t.noticePasswordUpdated);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : t.feedLoadError);
    }
  };

  // --- Filters handlers ---
  const handleFilterToggle = async (key: 'filterShorts' | 'hideLive', value: boolean) => {
    const res = await api.updateSettings({ [key]: value });
    onSettingsChanged(res.settings);
    onNotice(t.noticeFiltersUpdated);
  };

  const handleSaveKeywords = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFilters(true);
    try {
      const res = await api.updateSettings({ blockedKeywords });
      onSettingsChanged(res.settings);
      onNotice(t.noticeKeywordsSaved);
    } finally {
      setSavingFilters(false);
    }
  };

  const handleSelectLanguage = (next: AppLang) => {
    setLang(next);
    setSuggestLang(next);
    const label = next === 'en' ? 'Language changed: English' : next === 'es' ? 'Idioma cambiado: Español' : 'Язык изменён: Русский';
    onNotice(label);
  };

  const visibleChannels =
    filterListCatId === 'all'
      ? channels
      : channels.filter((c) => c.categoryId === filterListCatId);

  return (
    <div className="max-w-[1160px] mx-auto px-3 sm:px-6 py-5 pb-24 md:pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-black/[0.08] dark:border-white/[0.1]">
        <div>
          <h1 className="text-[22px] sm:text-[24px] font-bold tracking-tight">{t.adminTitle}</h1>
          <p className="mt-1 text-[13px] text-[#606060] dark:text-[#aaaaaa]">
            {t.adminSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'channels', label: t.tabChannels },
              { id: 'categories', label: t.tabCategories },
              { id: 'users', label: t.tabUsers },
              { id: 'filters', label: t.tabFilters },
              { id: 'about', label: t.tabAbout },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`h-8 px-3.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-white dark:bg-[#2c2c2c] text-[#0f0f0f] dark:text-[#f1f1f1] shadow-sm'
                  : 'text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* === TAB 1: CHANNELS === */}
      {tab === 'channels' && (
        <div className="mt-6 space-y-8">
          {/* Add by URL / Handle */}
          <section>
            <h2 className="text-[15px] font-semibold mb-3">
              {t.addChannelTitle}
            </h2>
            <form onSubmit={handleAddDirect} className="grid grid-cols-1 sm:grid-cols-[1fr_200px_auto] gap-2.5">
              <input
                type="text"
                value={directInput}
                onChange={(e) => setDirectInput(e.target.value)}
                placeholder={t.addChannelPlaceholder}
                className="h-10 px-4 rounded-full border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] text-[14px] focus:outline-none focus:border-[#065fd4] dark:focus:border-[#3ea6ff]"
              />
              <select
                value={selectedCatId}
                onChange={(e) => setSelectedCatId(e.target.value ? Number(e.target.value) : '')}
                aria-label={t.channelCategoryAria}
                className="h-10 px-3.5 rounded-full border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] text-[14px] focus:outline-none cursor-pointer"
              >
                <option value="">{t.noCategory}</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {translateCategoryName(cat.name)}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={addingDirect}
                className="h-10 px-5 rounded-full bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] hover:opacity-90 disabled:opacity-50 text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {addingDirect ? <Loader2 className="w-4 h-4 animate-spin" /> : <YtPlusIcon className="w-5 h-5" />}
                <span>{t.add}</span>
              </button>
            </form>
          </section>

          {/* Suggest real YouTube channels by category */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <h2 className="text-[15px] font-semibold">
                {t.suggestTitle}
              </h2>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/[0.06] dark:bg-white/[0.08]">
                {LANG_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setSuggestLang(opt.code)}
                    className={`h-7 px-2.5 rounded-md text-[12px] font-semibold uppercase cursor-pointer ${
                      suggestLang === opt.code
                        ? 'bg-white dark:bg-[#2c2c2c] text-[#0f0f0f] dark:text-[#f1f1f1]'
                        : 'text-[#606060] dark:text-[#aaaaaa]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const isLoading = suggestingCatId === cat.id;
                const displayCat = translateCategoryName(cat.name);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleSuggestByCategory(cat.id)}
                    className={`h-9 px-3.5 rounded-lg text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      selectedCatId === cat.id && resultsHeader.includes(displayCat)
                        ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                        : 'bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16]'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{displayCat}</span>
                  </button>
                );
              })}
            </div>

            {/* Or manual search */}
            <form onSubmit={handleSearch} className="mt-4 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#717171] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchChannelPlaceholder}
                  className="w-full h-10 pl-10 pr-4 rounded-full border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] text-[14px] focus:outline-none focus:border-[#065fd4] dark:focus:border-[#3ea6ff]"
                />
              </div>
              <button
                type="submit"
                disabled={searching || searchQuery.trim().length < 2}
                className="h-10 px-5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] disabled:opacity-50 text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>{t.findBtn}</span>
              </button>
            </form>

            {channelError && (
              <p className="mt-2.5 text-[13px] text-red-600 dark:text-red-400">{channelError}</p>
            )}

            {searchResults.length > 0 && (
              <div className="mt-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[13px] font-medium text-[#606060] dark:text-[#aaaaaa]">
                    {resultsHeader}
                    {selectedCatId
                      ? t.willAddTo(
                          translateCategoryName(
                            categories.find((c) => c.id === selectedCatId)?.name || ''
                          )
                        )
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchResults([])}
                    className="text-[12px] text-[#606060] dark:text-[#aaaaaa] hover:underline cursor-pointer"
                  >
                    {t.hide}
                  </button>
                </div>

                <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] border border-black/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
                  {searchResults.map((res) => {
                    const isAdded = addedIds.has(res.channelId);
                    return (
                      <div
                        key={res.channelId}
                        className="flex items-center justify-between gap-3 p-3 bg-white dark:bg-[#161616]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ChannelAvatar src={res.avatarUrl} name={res.title} size="md" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-semibold truncate">{res.title}</div>
                            <div className="text-[12px] text-[#606060] dark:text-[#aaaaaa] truncate">
                              {[res.handle, res.subscriberText].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isAdded || busyId === res.channelId}
                          onClick={() => handleQuickAdd(res)}
                          className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                            isAdded
                              ? 'bg-black/[0.05] dark:bg-white/[0.08] text-[#606060] dark:text-[#aaaaaa]'
                              : 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] hover:opacity-90 cursor-pointer'
                          }`}
                        >
                          {busyId === res.channelId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>{t.added}</span>
                            </>
                          ) : (
                            <>
                              <YtPlusIcon className="w-4 h-4" />
                              <span>{t.add}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Existing channels list */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <h2 className="text-[15px] font-semibold">
                  {t.addedChannelsTitle} ·{' '}
                  <span className="font-mono-tabular font-normal text-[#606060] dark:text-[#aaaaaa]">
                    {channels.length}
                  </span>
                </h2>
                <select
                  value={filterListCatId}
                  onChange={(e) =>
                    setFilterListCatId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  className="h-8 px-2.5 rounded-lg bg-black/[0.06] dark:bg-white/[0.1] text-[12px] font-medium cursor-pointer"
                >
                  <option value="all">{t.allCategories}</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {translateCategoryName(cat.name)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                {channels.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExport}
                    className="h-8 px-3 rounded-full bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.exportBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-3 rounded-full bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t.importBtn}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>
            </div>

            {visibleChannels.length === 0 ? (
              <div className="py-12 text-center rounded-xl border border-dashed border-black/[0.15] dark:border-white/[0.15]">
                <p className="text-[14px] text-[#606060] dark:text-[#aaaaaa]">
                  {t.emptyChannelsList}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {visibleChannels.map((ch) => (
                  <div
                    key={ch.channelId}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#181818] ${
                      ch.enabled ? '' : 'opacity-55'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <ChannelAvatar src={ch.avatarUrl} name={ch.title} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-semibold truncate">{ch.title}</div>
                        <div className="mt-1 flex items-center gap-2">
                          <select
                            aria-label={`${t.channelCategoryAria}: ${ch.title}`}
                            value={ch.categoryId ?? ''}
                            onChange={async (e) => {
                              await api.updateChannel(ch.channelId, {
                                categoryId: e.target.value ? Number(e.target.value) : null,
                              });
                              await onDataChanged();
                            }}
                            className="h-7 px-2 rounded-md bg-black/[0.05] dark:bg-white/[0.08] text-[12px] text-[#0f0f0f] dark:text-[#f1f1f1] cursor-pointer"
                          >
                            <option value="">{t.noCategory}</option>
                            {categories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {translateCategoryName(cat.name)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.updateChannel(ch.channelId, { enabled: !ch.enabled });
                          await onDataChanged();
                        }}
                        title={ch.enabled ? t.hide : t.show}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-[#606060] dark:text-[#aaaaaa] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] cursor-pointer"
                      >
                        {ch.enabled ? <YtEyeIcon className="w-5 h-5" /> : <YtEyeOffIcon className="w-5 h-5" />}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.removeChannel(ch.channelId);
                          await onDataChanged();
                          onNotice(t.noticeChannelRemoved);
                        }}
                        title={t.delete}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-[#606060] dark:text-[#aaaaaa] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <YtTrashIcon className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* === TAB 2: CATEGORIES === */}
      {tab === 'categories' && (
        <div className="mt-6 max-w-[680px]">
          <form onSubmit={handleCreateCategory} className="flex gap-2.5">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder={t.newCategoryPlaceholder}
              maxLength={40}
              className="flex-1 h-10 px-4 rounded-full border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] text-[14px] focus:outline-none focus:border-[#065fd4] dark:focus:border-[#3ea6ff]"
            />
            <button
              type="submit"
              disabled={catBusy || newCatName.trim().length < 2}
              className="h-10 px-5 rounded-full bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] hover:opacity-90 disabled:opacity-50 text-[13px] font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>{t.create}</span>
            </button>
          </form>
          {catError && <p className="mt-2 text-[13px] text-red-600 dark:text-red-400">{catError}</p>}

          <div className="mt-5 divide-y divide-black/[0.06] dark:divide-white/[0.08] border border-black/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 p-3.5 bg-white dark:bg-[#181818]"
              >
                {editingCatId === cat.id ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={editingCatName}
                      onChange={(e) => setEditingCatName(e.target.value)}
                      className="flex-1 h-8 px-3 rounded-lg border border-[#cccccc] dark:border-[#3a3a3a] bg-white dark:bg-[#121212] text-[14px]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveRenameCat(cat.id)}
                      className="h-8 px-3 rounded-lg bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] text-[12px] font-semibold cursor-pointer"
                    >
                      {t.save}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCatId(null)}
                      className="h-8 px-2.5 text-[12px] text-[#606060] dark:text-[#aaaaaa] cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="text-[14px] font-semibold">{translateCategoryName(cat.name)}</div>
                      <div className="text-[12px] text-[#606060] dark:text-[#aaaaaa] font-mono-tabular">
                        {cat.channelCount ?? 0} {pluralChannels(cat.channelCount ?? 0)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(cat.id);
                          setEditingCatName(cat.name);
                        }}
                        className="h-8 px-3 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[12px] font-medium hover:bg-black/[0.1] dark:hover:bg-white/[0.14] cursor-pointer"
                      >
                        {t.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat.id)}
                        title={t.delete}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[#606060] dark:text-[#aaaaaa] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <YtTrashIcon className="w-5 h-5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === TAB 3: USERS === */}
      {tab === 'users' && (
        <div className="mt-6 max-w-[780px] space-y-6">
          <section className="p-4 sm:p-5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#181818]">
            <h2 className="text-[15px] font-semibold mb-3">{t.usersCreateTitle}</h2>
            <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_150px_auto] gap-2.5">
              <input
                type="text"
                required
                minLength={3}
                maxLength={32}
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder={t.loginLabel}
                className="h-10 px-3.5 rounded-xl border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] text-[14px] focus:outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t.passwordMinPlaceholder}
                className="h-10 px-3.5 rounded-xl border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] text-[14px] focus:outline-none"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="h-10 px-3 rounded-xl border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] text-[13px] cursor-pointer"
              >
                <option value="viewer">{t.roleViewer}</option>
                <option value="admin">{t.roleAdmin}</option>
              </select>
              <button
                type="submit"
                disabled={creatingUser}
                className="h-10 px-4 rounded-full bg-[#ff0033] hover:bg-[#e0002d] disabled:opacity-50 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {creatingUser ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                <span>{t.create}</span>
              </button>
            </form>
            {userError && <p className="mt-2.5 text-[13px] text-red-600 dark:text-red-400">{userError}</p>}
          </section>

          <section>
            <h2 className="text-[15px] font-semibold mb-3">
              {t.usersListTitle} · <span className="font-mono-tabular font-normal text-[#606060] dark:text-[#aaaaaa]">{users.length}</span>
            </h2>

            {usersLoading ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[#606060]" />
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] border border-black/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  return (
                    <div key={u.id} className="p-3.5 bg-white dark:bg-[#181818]">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-[14px] font-semibold flex items-center gap-2">
                            <span>{u.username}</span>
                            {!u.active && (
                              <span className="text-[12px] font-normal text-red-600 dark:text-red-400">
                                · {t.userDisabled}
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[#606060] dark:text-[#aaaaaa]">
                            {u.role === 'admin' ? t.roleAdmin : t.roleViewerFull} · {t.createdPrefix}{' '}
                            {formatDate(u.createdAt)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setResetUserId((curr) => (curr === u.id ? null : u.id));
                              setResetPasswordVal('');
                            }}
                            title={t.changePassword}
                            className="h-8 px-3 rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.1] dark:hover:bg-white/[0.14] text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>{t.passwordBtn}</span>
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.updateUser(u.id, { active: !u.active });
                                  await loadUsers();
                                }}
                                className="h-8 px-3 rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.1] dark:hover:bg-white/[0.14] text-[12px] font-medium cursor-pointer"
                              >
                                {u.active ? t.disableBtn : t.enableBtn}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.deleteUser(u.id);
                                  await loadUsers();
                                  onNotice(t.noticeUserDeleted);
                                }}
                                title={t.delete}
                                className="w-8 h-8 rounded-full flex items-center justify-center text-[#606060] dark:text-[#aaaaaa] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                              >
                                <YtTrashIcon className="w-5 h-5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {resetUserId === u.id && (
                        <div className="mt-3 flex gap-2">
                          <input
                            type="password"
                            value={resetPasswordVal}
                            onChange={(e) => setResetPasswordVal(e.target.value)}
                            placeholder={t.newPasswordPlaceholder}
                            className="flex-1 h-9 px-3 rounded-lg border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] text-[13px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleResetPassword(u.id)}
                            className="h-9 px-4 rounded-lg bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] text-[12px] font-semibold cursor-pointer"
                          >
                            {t.save}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* === TAB 4: FILTERS & SETTINGS === */}
      {tab === 'filters' && (
        <div className="mt-6 max-w-[680px] divide-y divide-black/[0.08] dark:divide-white/[0.08]">
          {/* Interface Language Selector: EN / RU / ES */}
          <div className="py-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[15px] font-semibold">{t.language}</div>
              <p className="mt-0.5 text-[13px] text-[#606060] dark:text-[#aaaaaa]">
                {t.languageDesc}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-black/[0.06] dark:bg-white/[0.08] shrink-0">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => handleSelectLanguage(opt.code)}
                  className={`h-8 px-3.5 rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    lang === opt.code
                      ? 'bg-white dark:bg-[#2c2c2c] text-[#0f0f0f] dark:text-[#f1f1f1] shadow-xs'
                      : 'text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="py-5 flex items-center justify-between gap-6 cursor-pointer">
            <div>
              <div className="text-[15px] font-semibold">{t.filterShortsTitle}</div>
              <p className="mt-0.5 text-[13px] text-[#606060] dark:text-[#aaaaaa]">
                {t.filterShortsDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.filterShorts}
              onChange={(e) => handleFilterToggle('filterShorts', e.target.checked)}
              className="sr-only peer"
            />
            <span className="w-11 h-6 rounded-full bg-black/[0.2] dark:bg-white/[0.2] peer-checked:bg-[#ff0033] relative transition-colors shrink-0 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
          </label>

          <label className="py-5 flex items-center justify-between gap-6 cursor-pointer">
            <div>
              <div className="text-[15px] font-semibold">{t.filterLiveTitle}</div>
              <p className="mt-0.5 text-[13px] text-[#606060] dark:text-[#aaaaaa]">
                {t.filterLiveDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.hideLive}
              onChange={(e) => handleFilterToggle('hideLive', e.target.checked)}
              className="sr-only peer"
            />
            <span className="w-11 h-6 rounded-full bg-black/[0.2] dark:bg-white/[0.2] peer-checked:bg-[#ff0033] relative transition-colors shrink-0 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
          </label>

          <form onSubmit={handleSaveKeywords} className="py-5">
            <label htmlFor="admin-blocked" className="block text-[15px] font-semibold">
              {t.blockedKeywordsTitle}
            </label>
            <p className="mt-0.5 text-[13px] text-[#606060] dark:text-[#aaaaaa]">
              {t.blockedKeywordsDesc}
            </p>
            <textarea
              id="admin-blocked"
              value={blockedKeywords}
              onChange={(e) => setBlockedKeywords(e.target.value)}
              rows={3}
              placeholder={t.blockedKeywordsPlaceholder}
              className="mt-3 w-full rounded-xl border border-[#cccccc] dark:border-[#343434] bg-white dark:bg-[#121212] p-3 text-[14px] focus:outline-none"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={savingFilters}
                className="h-9 px-5 rounded-full bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] hover:opacity-90 disabled:opacity-50 text-[13px] font-semibold cursor-pointer"
              >
                {t.save}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await api.resetSettings();
                  onSettingsChanged(res.settings);
                  setBlockedKeywords('');
                  onNotice(t.noticeFiltersReset);
                }}
                className="h-9 px-4 rounded-full bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[13px] font-medium cursor-pointer"
              >
                {t.resetFiltersBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* === TAB 5: ABOUT PROJECT (EN / RU / ES) === */}
      {tab === 'about' && (
        <div className="mt-6 space-y-6">
          <div>
            <h2 className="text-[18px] font-bold">{t.aboutProjectTitle}</h2>
            <p className="mt-1 text-[13px] text-[#606060] dark:text-[#aaaaaa]">
              {t.aboutProjectSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {(['en', 'ru', 'es'] as const).map((code) => {
              const block = PROJECT_DESCRIPTIONS[code];
              const isActive = lang === code;
              return (
                <section
                  key={code}
                  className={`rounded-2xl border p-5 bg-white dark:bg-[#181818] flex flex-col gap-3 transition-colors ${
                    isActive
                      ? 'border-[#ff0033]/50 ring-1 ring-[#ff0033]/25'
                      : 'border-black/[0.08] dark:border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold uppercase tracking-wide text-[#606060] dark:text-[#aaaaaa]">
                      {block.badge}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSelectLanguage(code)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        isActive
                          ? 'bg-[#ff0033] text-white'
                          : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16]'
                      }`}
                    >
                      {code.toUpperCase()}
                    </button>
                  </div>

                  <div>
                    <h3 className="text-[17px] font-bold">{block.heading}</h3>
                    <p className="mt-0.5 text-[13px] font-medium text-[#606060] dark:text-[#cccccc]">
                      {block.tagline}
                    </p>
                  </div>

                  <p className="text-[13.5px] leading-[1.55] text-[#222222] dark:text-[#d8d8d8]">
                    {block.summary}
                  </p>

                  <ul className="mt-1 space-y-1.5 text-[12.5px] leading-[1.45] text-[#555555] dark:text-[#aaaaaa] list-disc pl-4">
                    {block.highlights.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
