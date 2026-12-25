import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { pluralizeRu } from './utils';

export type AppLang = 'en' | 'ru' | 'es';

export const LANG_STORAGE_KEY = 'cyt_lang';

export const LANG_OPTIONS: Array<{ code: AppLang; label: string; nativeName: string }> = [
  { code: 'en', label: 'EN', nativeName: 'English' },
  { code: 'ru', label: 'RU', nativeName: 'Русский' },
  { code: 'es', label: 'ES', nativeName: 'Español' },
];

export interface ProjectDescriptionBlock {
  lang: AppLang;
  badge: string;
  heading: string;
  tagline: string;
  summary: string;
  highlights: string[];
}

export const PROJECT_DESCRIPTIONS: Record<AppLang, ProjectDescriptionBlock> = {
  en: {
    lang: 'en',
    badge: 'EN · English',
    heading: 'YouTube Clean',
    tagline: 'A distraction-free YouTube viewer built around curated channels.',
    summary:
      'YouTube Clean is a calm, ad-free video shell that removes Shorts, comments, likes, live streams, and algorithmic recommendations. An administrator organizes trusted YouTube channels by category and manages read-only viewer accounts backed by SQLite.',
    highlights: [
      'No Shorts, ads, comments, likes, chats, or autoplay recommendation loops',
      'Fresh channel updates always shown first with seen/unread tracking',
      'Role-based access: one admin configures channels, categories, filters, and viewer accounts',
      'Custom YouTube-style player with live translation, subtitles, and optional voiceover',
      'Separate builds for web/PWA, Android smartphones, Android TV (_atv), and Windows Desktop (installer & portable)',
    ],
  },
  ru: {
    lang: 'ru',
    badge: 'RU · Русский',
    heading: 'YouTube Чистый',
    tagline: 'Спокойная обложка YouTube без алгоритмов и лишнего шума.',
    summary:
      'YouTube Чистый — это чистый клиент для просмотра только выбранных каналов без Shorts, рекламы, комментариев, лайков, прямых эфиров и рекомендаций. Администратор формирует библиотеку по категориям и заводит учётные записи зрителей с правами только на просмотр (хранение в SQLite).',
    highlights: [
      'Полное отсутствие Shorts, рекламы, комментариев, лайков, чатов и случайных рекомендаций',
      'Свежие обновления каналов всегда показываются первыми с отметками просмотренного',
      'Ролевая модель: только администратор управляет каналами, категориями, фильтрами и пользователями',
      'Плеер в стиле YouTube с переводом роликов на лету, субтитрами и озвучкой',
      'Раздельные сборки для браузера/PWA, смартфонов Android, Android TV (_atv) и Windows (установщик и portable)',
    ],
  },
  es: {
    lang: 'es',
    badge: 'ES · Español',
    heading: 'YouTube Limpio',
    tagline: 'Un visor de YouTube sin distracciones centrado en canales seleccionados.',
    summary:
      'YouTube Limpio es una interfaz minimalista y sin anuncios que elimina Shorts, comentarios, «me gusta», transmisiones en directo y recomendaciones algorítmicas. El administrador organiza los canales por categoría y crea cuentas de solo lectura almacenadas en SQLite.',
    highlights: [
      'Sin Shorts, anuncios, comentarios, «me gusta», chats ni recomendaciones automáticas',
      'Las novedades de cada canal aparecen siempre primero con control de vistos',
      'Control por roles: solo el administrador gestiona canales, categorías, filtros y usuarios',
      'Reproductor al estilo YouTube con traducción en vivo, subtítulos y doblaje opcional',
      'Compilaciones separadas para web/PWA, Android móvil, Android TV (_atv) y Windows (instalador y portátil)',
    ],
  },
};

export interface Translations {
  // Brand & common
  appName: string;
  searchPlaceholder: string;
  searchAria: string;
  clear: string;
  save: string;
  cancel: string;
  delete: string;
  edit: string;
  add: string;
  added: string;
  hide: string;
  show: string;
  create: string;
  refresh: string;
  close: string;
  all: string;
  noCategory: string;
  allCategories: string;
  newBadge: string;
  reset: string;
  retry: string;
  copyCmd: string;
  language: string;
  languageDesc: string;
  offlineNotice: string;
  justNow: string;
  yesterday: string;

  // Navigation
  navHome: string;
  navUpdates: string;
  navUpdatesShort: string;
  navChannels: string;
  navAdmin: string;
  navAdminShort: string;
  categoriesTitle: string;
  subscriptionsTitle: string;
  mobileNavAria: string;

  // Header & menu
  menuAria: string;
  homeAria: string;
  manage: string;
  installApp: string;
  tvMode: string;
  tvModeTitle: string;
  lightTheme: string;
  darkTheme: string;
  profileAria: string;
  roleAdmin: string;
  roleViewer: string;
  roleViewerFull: string;
  appsAndBuilds: string;
  logout: string;

  // Login
  loginSetupTitle: string;
  loginTitle: string;
  loginSetupDesc: string;
  loginDesc: string;
  loginLabel: string;
  loginPlaceholder: string;
  passwordLabel: string;
  passwordPlaceholderSetup: string;
  passwordPlaceholder: string;
  showPassword: string;
  hidePassword: string;
  createAdminBtn: string;
  signInBtn: string;
  loginFooterNote: string;
  loginError: string;
  toggleThemeAria: string;

  // Home / Updates / Channels views
  channelsByCategoryTitle: string;
  configure: string;
  noChannelsAdmin: string;
  noChannelsViewer: string;
  updatedPrefix: string;
  channelFallback: string;
  freshUpdatesTitle: string;
  newVideosCount: (n: number) => string;
  allUpdatesSeen: string;
  markRead: string;
  markAllRead: string;
  noNewUpdates: string;
  goToAllVideos: string;
  channelFilterLabel: string;
  refreshFeedTitle: string;
  fillChannelsTitle: string;
  emptyFeedTitle: string;
  fillChannelsDesc: string;
  emptyFeedDesc: string;
  goToManage: string;
  searchNoResults: string;
  categoryEmptyAfterFilter: string;
  newUpdatesSection: string;
  earlierSection: string;
  noticeMarkedRead: string;
  noticeStatusError: string;
  noticeAdminCreated: string;
  feedLoadError: string;

  // Admin panel
  adminTitle: string;
  adminSubtitle: string;
  tabChannels: string;
  tabCategories: string;
  tabUsers: string;
  tabFilters: string;
  tabAbout: string;
  addChannelTitle: string;
  addChannelPlaceholder: string;
  channelCategoryAria: string;
  suggestTitle: string;
  searchChannelPlaceholder: string;
  findBtn: string;
  searchHeader: (q: string) => string;
  suggestHeader: (cat: string, lang: string) => string;
  willAddTo: (cat: string) => string;
  noChannelsFound: string;
  nothingForCategory: string;
  addedChannelsTitle: string;
  exportBtn: string;
  importBtn: string;
  emptyChannelsList: string;
  newCategoryPlaceholder: string;
  usersCreateTitle: string;
  passwordMinPlaceholder: string;
  usersListTitle: string;
  userDisabled: string;
  createdPrefix: string;
  changePassword: string;
  passwordBtn: string;
  disableBtn: string;
  enableBtn: string;
  newPasswordPlaceholder: string;
  filterShortsTitle: string;
  filterShortsDesc: string;
  filterLiveTitle: string;
  filterLiveDesc: string;
  blockedKeywordsTitle: string;
  blockedKeywordsDesc: string;
  blockedKeywordsPlaceholder: string;
  resetFiltersBtn: string;
  aboutProjectTitle: string;
  aboutProjectSubtitle: string;
  noticeChannelAdded: string;
  noticeChannelRemoved: string;
  noticeCategoryCreated: string;
  noticeCategoryRenamed: string;
  noticeCategoryDeleted: string;
  noticeUserCreated: string;
  noticePasswordUpdated: string;
  noticeUserDeleted: string;
  noticeFiltersUpdated: string;
  noticeKeywordsSaved: string;
  noticeFiltersReset: string;
  noticeLanguageChanged: string;
  errJsonArray: string;
  errMinPassword: string;

  // Apps Modal
  appsModalTitle: string;
  appsModalDesc: string;
  openTvMode: string;
  pwaTitle: string;
  pwaIosDesc: string;
  pwaOtherDesc: string;
  installBtn: string;
  howToInstall: string;
  iosSteps: string;
  androidMobileTitle: string;
  androidMobileDesc: string;
  androidAtvTitle: string;
  androidAtvDesc: string;
  windowsTitle: string;
  windowsDesc: string;

  // TV App
  tvSearch: string;
  tvHome: string;
  tvUpdates: string;
  tvChannels: string;
  tvExit: string;
  tvLogout: string;
  tvSearchPlaceholder: string;
  tvClear: string;
  tvFound: (n: number) => string;
  tvRecentVideos: string;
  tvNoChannelsAdmin: string;
  tvNoChannelsViewer: string;
  tvWatch: string;
  tvRefresh: string;
  tvAllLatest: string;
  tvNoNewVideos: string;
  tvFreshUpdatesCount: (n: number) => string;
  tvEmptyTitle: string;
  tvLoadingVideos: string;
  tvLangPrefix: string;
}

const DEFAULT_CATEGORY_MAP: Record<string, Record<AppLang, string>> = {
  технологии: { ru: 'Технологии', en: 'Technology', es: 'Tecnología' },
  наука: { ru: 'Наука', en: 'Science', es: 'Ciencia' },
  техника: { ru: 'Техника', en: 'Engineering', es: 'Ingeniería' },
  diy: { ru: 'DIY', en: 'DIY', es: 'Bricolaje / DIY' },
  история: { ru: 'История', en: 'History', es: 'Historia' },
  философия: { ru: 'Философия', en: 'Philosophy', es: 'Filosofía' },
  книги: { ru: 'Книги', en: 'Books', es: 'Libros' },
};

const TRANSLATIONS: Record<AppLang, Translations> = {
  ru: {
    appName: 'YouTube Чистый',
    searchPlaceholder: 'Введите запрос',
    searchAria: 'Искать',
    clear: 'Очистить',
    save: 'Сохранить',
    cancel: 'Отмена',
    delete: 'Удалить',
    edit: 'Изменить',
    add: 'Добавить',
    added: 'Добавлен',
    hide: 'Скрыть',
    show: 'Показать',
    create: 'Создать',
    refresh: 'Обновить',
    close: 'Закрыть',
    all: 'Все',
    noCategory: 'Без категории',
    allCategories: 'Все категории',
    newBadge: 'Новое',
    reset: 'Сбросить',
    retry: 'Повторить',
    copyCmd: 'Скопировать команду',
    language: 'Язык интерфейса',
    languageDesc: 'Применяется сразу ко всем разделам приложения и сохраняется на этом устройстве.',
    offlineNotice: 'Нет подключения — показаны сохранённые данные',
    justNow: 'только что',
    yesterday: 'вчера',

    navHome: 'Главная',
    navUpdates: 'Обновления',
    navUpdatesShort: 'Новое',
    navChannels: 'Каналы',
    navAdmin: 'Управление',
    navAdminShort: 'Админ',
    categoriesTitle: 'Категории',
    subscriptionsTitle: 'Подписки',
    mobileNavAria: 'Мобильная навигация',

    menuAria: 'Меню',
    homeAria: 'На главную',
    manage: 'Управление',
    installApp: 'Установить',
    tvMode: 'Режим Android TV',
    tvModeTitle: 'Режим Android TV (управление с пульта)',
    lightTheme: 'Светлая тема',
    darkTheme: 'Тёмная тема',
    profileAria: 'Профиль',
    roleAdmin: 'Администратор',
    roleViewer: 'Только просмотр',
    roleViewerFull: 'Зритель (только просмотр)',
    appsAndBuilds: 'Приложения и сборки',
    logout: 'Выйти',

    loginSetupTitle: 'Создание администратора',
    loginTitle: 'Вход',
    loginSetupDesc: 'Первый запуск. Задайте логин и пароль администратора — после этого форма закроется навсегда.',
    loginDesc: 'Чистый YouTube без Shorts, рекламы, комментариев и рекомендаций.',
    loginLabel: 'Логин',
    loginPlaceholder: 'Введите логин',
    passwordLabel: 'Пароль',
    passwordPlaceholderSetup: 'Минимум 6 символов',
    passwordPlaceholder: 'Введите пароль',
    showPassword: 'Показать пароль',
    hidePassword: 'Скрыть пароль',
    createAdminBtn: 'Создать администратора',
    signInBtn: 'Войти',
    loginFooterNote: 'Учётные записи создаёт только администратор.',
    loginError: 'Ошибка входа',
    toggleThemeAria: 'Переключить тему',

    channelsByCategoryTitle: 'Каналы по категориям',
    configure: 'Настроить',
    noChannelsAdmin: 'Каналы ещё не добавлены. Откройте раздел «Управление».',
    noChannelsViewer: 'Администратор ещё не добавил каналы.',
    updatedPrefix: 'Обновлено',
    channelFallback: 'Канал',
    freshUpdatesTitle: 'Свежие обновления',
    newVideosCount: (n) => `Новых видео: ${n}`,
    allUpdatesSeen: 'Вы посмотрели все обновления',
    markRead: 'Прочитано',
    markAllRead: 'Отметить прочитанными',
    noNewUpdates: 'Новых невыполненных обновлений нет.',
    goToAllVideos: 'Перейти ко всем видео',
    channelFilterLabel: 'Канал:',
    refreshFeedTitle: 'Обновить ленту',
    fillChannelsTitle: 'Заполните список каналов',
    emptyFeedTitle: 'Лента пока пуста',
    fillChannelsDesc: 'Категории уже готовы: Технологии, Наука, Техника, DIY, История, Философия, Книги. Перейдите в управление, чтобы подобрать и добавить каналы.',
    emptyFeedDesc: 'Администратор ещё не добавил каналы в библиотеку.',
    goToManage: 'Перейти в управление',
    searchNoResults: 'По вашему запросу ничего не найдено.',
    categoryEmptyAfterFilter: 'В этой категории пока нет видео после фильтрации.',
    newUpdatesSection: 'Новые обновления',
    earlierSection: 'Ранее',
    noticeMarkedRead: 'Все обновления отмечены просмотренными',
    noticeStatusError: 'Не удалось обновить статус',
    noticeAdminCreated: 'Администратор создан. Можно добавлять каналы.',
    feedLoadError: 'Не удалось загрузить ленту',

    adminTitle: 'Управление',
    adminSubtitle: 'Обычные пользователи могут только смотреть выбранные вами каналы.',
    tabChannels: 'Каналы',
    tabCategories: 'Категории',
    tabUsers: 'Пользователи',
    tabFilters: 'Фильтры',
    tabAbout: 'О проекте',
    addChannelTitle: 'Добавить канал с категорией',
    addChannelPlaceholder: 'Ссылка YouTube, @handle или UC...',
    channelCategoryAria: 'Категория канала',
    suggestTitle: 'Предложить каналы по категориям',
    searchChannelPlaceholder: 'Или найдите любой канал по названию...',
    findBtn: 'Найти',
    searchHeader: (q) => `Поиск: «${q}»`,
    suggestHeader: (cat, lang) => `Подбор для «${cat}» (${lang.toUpperCase()})`,
    willAddTo: (cat) => ` · добавится в «${cat}»`,
    noChannelsFound: 'Ничего не найдено — попробуйте вставить ссылку или @handle',
    nothingForCategory: 'По этой категории пока ничего не нашлось',
    addedChannelsTitle: 'Добавленные каналы',
    exportBtn: 'Экспорт',
    importBtn: 'Импорт',
    emptyChannelsList: 'Список каналов пуст. Нажмите на категорию выше, чтобы подобрать реальные каналы с YouTube, или вставьте ссылку.',
    newCategoryPlaceholder: 'Новая категория',
    usersCreateTitle: 'Завести нового пользователя',
    passwordMinPlaceholder: 'Пароль (мин. 6)',
    usersListTitle: 'Пользователи',
    userDisabled: 'отключён',
    createdPrefix: 'создан',
    changePassword: 'Сменить пароль',
    passwordBtn: 'Пароль',
    disableBtn: 'Отключить',
    enableBtn: 'Включить',
    newPasswordPlaceholder: 'Новый пароль (мин. 6 символов)',
    filterShortsTitle: 'Убирать Shorts',
    filterShortsDesc: 'Скрывает вертикальные ролики для всех пользователей с кэшированием в SQLite.',
    filterLiveTitle: 'Скрывать стримы и эфиры',
    filterLiveDesc: 'Исключает трансляции и прямые эфиры из общей ленты.',
    blockedKeywordsTitle: 'Стоп-слова в заголовках',
    blockedKeywordsDesc: 'Видео с этими словами (через запятую) автоматически исключаются.',
    blockedKeywordsPlaceholder: 'реклама, розыгрыш, распаковка',
    resetFiltersBtn: 'Сбросить фильтры',
    aboutProjectTitle: 'Описание проекта',
    aboutProjectSubtitle: 'Информация о проекте на трёх языках: English, Русский и Español.',
    noticeChannelAdded: 'Канал добавлен',
    noticeChannelRemoved: 'Канал удалён',
    noticeCategoryCreated: 'Категория создана',
    noticeCategoryRenamed: 'Категория переименована',
    noticeCategoryDeleted: 'Категория удалена',
    noticeUserCreated: 'Пользователь создан',
    noticePasswordUpdated: 'Пароль обновлён',
    noticeUserDeleted: 'Пользователь удалён',
    noticeFiltersUpdated: 'Фильтры обновлены',
    noticeKeywordsSaved: 'Стоп-слова сохранены',
    noticeFiltersReset: 'Фильтры сброшены',
    noticeLanguageChanged: 'Язык изменён: Русский',
    errJsonArray: 'Файл должен содержать JSON-массив каналов',
    errMinPassword: 'Новый пароль минимум 6 символов',

    appsModalTitle: 'Приложения и сборки',
    appsModalDesc: 'Два отдельных APK (смартфон и Android TV) без переключения и Windows-приложение с адаптивной рамкой.',
    openTvMode: 'Открыть ТВ-режим',
    pwaTitle: 'Быстрая установка (PWA)',
    pwaIosDesc: 'Добавьте иконку на экран «Домой» через меню «Поделиться» в Safari.',
    pwaOtherDesc: 'Работает сразу на Android и Windows в отдельном окне без браузерной рамки.',
    installBtn: 'Установить',
    howToInstall: 'Как установить',
    iosSteps: '1. Нажмите «Поделиться» в Safari. 2. Выберите «На экран „Домой“».',
    androidMobileTitle: 'Android (смартфон) — youtube_clean_mobile.apk',
    androidMobileDesc: 'Отдельный проект android_mobile/ (ru.cleanyoutube.app_mobile) без кнопки ТВ-режима.',
    androidAtvTitle: 'Android TV — youtube_clean_atv.apk',
    androidAtvDesc: 'Отдельный проект android_atv/ (ru.cleanyoutube.app_atv) только для ТВ, без выхода в обычный режим.',
    windowsTitle: 'Windows (Setup и Portable .exe)',
    windowsDesc: 'Оболочка Electron: установщик и портативная версия с бесшовной рамкой окна под светлую и тёмную тему.',

    tvSearch: 'Поиск',
    tvHome: 'Главная',
    tvUpdates: 'Обновления',
    tvChannels: 'Каналы',
    tvExit: 'Обычный вид',
    tvLogout: 'Выйти',
    tvSearchPlaceholder: 'Введите название…',
    tvClear: 'Очистить',
    tvFound: (n) => `Найдено: ${n}`,
    tvRecentVideos: 'Недавние видео',
    tvNoChannelsAdmin: 'Каналы ещё не добавлены. Добавьте их в обычном режиме в разделе «Управление».',
    tvNoChannelsViewer: 'Каналы ещё не добавлены администратором.',
    tvWatch: 'Смотреть',
    tvRefresh: 'Обновить',
    tvAllLatest: 'Все последние видео',
    tvNoNewVideos: 'Новых видео пока нет',
    tvFreshUpdatesCount: (n) => `Свежие обновления (${n})`,
    tvEmptyTitle: 'YouTube Чистый ТВ',
    tvLoadingVideos: 'Загрузка свежих роликов…',
    tvLangPrefix: 'Язык',
  },

  en: {
    appName: 'YouTube Clean',
    searchPlaceholder: 'Search',
    searchAria: 'Search',
    clear: 'Clear',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    add: 'Add',
    added: 'Added',
    hide: 'Hide',
    show: 'Show',
    create: 'Create',
    refresh: 'Refresh',
    close: 'Close',
    all: 'All',
    noCategory: 'Uncategorized',
    allCategories: 'All categories',
    newBadge: 'New',
    reset: 'Reset',
    retry: 'Retry',
    copyCmd: 'Copy command',
    language: 'Interface language',
    languageDesc: 'Applies immediately across the entire app and is saved on this device.',
    offlineNotice: 'Offline — showing cached data',
    justNow: 'just now',
    yesterday: 'yesterday',

    navHome: 'Home',
    navUpdates: 'Updates',
    navUpdatesShort: 'New',
    navChannels: 'Channels',
    navAdmin: 'Settings',
    navAdminShort: 'Admin',
    categoriesTitle: 'Categories',
    subscriptionsTitle: 'Subscriptions',
    mobileNavAria: 'Mobile navigation',

    menuAria: 'Menu',
    homeAria: 'Go home',
    manage: 'Manage',
    installApp: 'Install',
    tvMode: 'Android TV mode',
    tvModeTitle: 'Android TV mode (remote control)',
    lightTheme: 'Light theme',
    darkTheme: 'Dark theme',
    profileAria: 'Profile',
    roleAdmin: 'Administrator',
    roleViewer: 'View only',
    roleViewerFull: 'Viewer (read-only)',
    appsAndBuilds: 'Apps & builds',
    logout: 'Sign out',

    loginSetupTitle: 'Create administrator',
    loginTitle: 'Sign in',
    loginSetupDesc: 'First launch. Set the administrator username and password — this setup form will close permanently afterward.',
    loginDesc: 'Clean YouTube without Shorts, ads, comments, or recommendations.',
    loginLabel: 'Username',
    loginPlaceholder: 'Enter username',
    passwordLabel: 'Password',
    passwordPlaceholderSetup: 'Minimum 6 characters',
    passwordPlaceholder: 'Enter password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    createAdminBtn: 'Create administrator',
    signInBtn: 'Sign in',
    loginFooterNote: 'Accounts can only be created by the administrator.',
    loginError: 'Sign-in error',
    toggleThemeAria: 'Toggle theme',

    channelsByCategoryTitle: 'Channels by category',
    configure: 'Configure',
    noChannelsAdmin: 'No channels added yet. Open Settings to add some.',
    noChannelsViewer: 'The administrator has not added any channels yet.',
    updatedPrefix: 'Updated',
    channelFallback: 'Channel',
    freshUpdatesTitle: 'Fresh updates',
    newVideosCount: (n) => `New videos: ${n}`,
    allUpdatesSeen: 'You are all caught up',
    markRead: 'Mark read',
    markAllRead: 'Mark all read',
    noNewUpdates: 'No unread updates right now.',
    goToAllVideos: 'View all videos',
    channelFilterLabel: 'Channel:',
    refreshFeedTitle: 'Refresh feed',
    fillChannelsTitle: 'Add your channels',
    emptyFeedTitle: 'Feed is empty',
    fillChannelsDesc: 'Categories are ready: Technology, Science, Engineering, DIY, History, Philosophy, Books. Open Settings to discover and add channels.',
    emptyFeedDesc: 'The administrator has not added any channels to the library yet.',
    goToManage: 'Open Settings',
    searchNoResults: 'No videos match your search.',
    categoryEmptyAfterFilter: 'No videos left in this category after filtering.',
    newUpdatesSection: 'New updates',
    earlierSection: 'Earlier',
    noticeMarkedRead: 'All updates marked as read',
    noticeStatusError: 'Failed to update status',
    noticeAdminCreated: 'Administrator created. You can now add channels.',
    feedLoadError: 'Failed to load feed',

    adminTitle: 'Settings & Management',
    adminSubtitle: 'Regular users can only watch the channels you select.',
    tabChannels: 'Channels',
    tabCategories: 'Categories',
    tabUsers: 'Users',
    tabFilters: 'Filters',
    tabAbout: 'About',
    addChannelTitle: 'Add channel with category',
    addChannelPlaceholder: 'YouTube URL, @handle or UC...',
    channelCategoryAria: 'Channel category',
    suggestTitle: 'Suggest channels by category',
    searchChannelPlaceholder: 'Or search any channel by name...',
    findBtn: 'Find',
    searchHeader: (q) => `Search: "${q}"`,
    suggestHeader: (cat, lang) => `Suggestions for "${cat}" (${lang.toUpperCase()})`,
    willAddTo: (cat) => ` · adds to "${cat}"`,
    noChannelsFound: 'Nothing found — try pasting a URL or @handle',
    nothingForCategory: 'No suggestions found for this category yet',
    addedChannelsTitle: 'Added channels',
    exportBtn: 'Export',
    importBtn: 'Import',
    emptyChannelsList: 'No channels yet. Click a category above to discover real YouTube channels, or paste a link.',
    newCategoryPlaceholder: 'New category',
    usersCreateTitle: 'Create new user',
    passwordMinPlaceholder: 'Password (min. 6)',
    usersListTitle: 'Users',
    userDisabled: 'disabled',
    createdPrefix: 'created',
    changePassword: 'Change password',
    passwordBtn: 'Password',
    disableBtn: 'Disable',
    enableBtn: 'Enable',
    newPasswordPlaceholder: 'New password (min. 6 chars)',
    filterShortsTitle: 'Hide Shorts',
    filterShortsDesc: 'Hides vertical short-form videos for all users with SQLite caching.',
    filterLiveTitle: 'Hide live streams',
    filterLiveDesc: 'Excludes live broadcasts and streams from the feed.',
    blockedKeywordsTitle: 'Blocked title keywords',
    blockedKeywordsDesc: 'Videos matching these comma-separated words are automatically excluded.',
    blockedKeywordsPlaceholder: 'ad, giveaway, unboxing',
    resetFiltersBtn: 'Reset filters',
    aboutProjectTitle: 'Project description',
    aboutProjectSubtitle: 'Project overview in three languages: English, Русский, and Español.',
    noticeChannelAdded: 'Channel added',
    noticeChannelRemoved: 'Channel removed',
    noticeCategoryCreated: 'Category created',
    noticeCategoryRenamed: 'Category renamed',
    noticeCategoryDeleted: 'Category deleted',
    noticeUserCreated: 'User created',
    noticePasswordUpdated: 'Password updated',
    noticeUserDeleted: 'User deleted',
    noticeFiltersUpdated: 'Filters updated',
    noticeKeywordsSaved: 'Blocked keywords saved',
    noticeFiltersReset: 'Filters reset',
    noticeLanguageChanged: 'Language changed: English',
    errJsonArray: 'File must contain a JSON array of channels',
    errMinPassword: 'New password must be at least 6 characters',

    appsModalTitle: 'Apps & Builds',
    appsModalDesc: 'Two separate APKs (smartphone & Android TV) with no mode switching, plus a theme-synced Windows app.',
    openTvMode: 'Open TV mode',
    pwaTitle: 'Quick install (PWA)',
    pwaIosDesc: 'Add to Home Screen from Safari Share menu.',
    pwaOtherDesc: 'Installs directly on Android and Windows as a standalone window.',
    installBtn: 'Install',
    howToInstall: 'How to install',
    iosSteps: '1. Tap Share in Safari. 2. Select "Add to Home Screen".',
    androidMobileTitle: 'Android (Smartphone) — youtube_clean_mobile.apk',
    androidMobileDesc: 'Standalone android_mobile/ project (ru.cleanyoutube.app_mobile) with no TV toggle.',
    androidAtvTitle: 'Android TV — youtube_clean_atv.apk',
    androidAtvDesc: 'Standalone android_atv/ project (ru.cleanyoutube.app_atv) locked to TV remote UI.',
    windowsTitle: 'Windows (Setup & Portable .exe)',
    windowsDesc: 'Electron wrapper: installer and portable builds with a seamless theme-synced window frame.',

    tvSearch: 'Search',
    tvHome: 'Home',
    tvUpdates: 'Updates',
    tvChannels: 'Channels',
    tvExit: 'Standard view',
    tvLogout: 'Sign out',
    tvSearchPlaceholder: 'Type to search…',
    tvClear: 'Clear',
    tvFound: (n) => `Found: ${n}`,
    tvRecentVideos: 'Recent videos',
    tvNoChannelsAdmin: 'No channels added yet. Add them in standard mode under Settings.',
    tvNoChannelsViewer: 'No channels have been added by the administrator yet.',
    tvWatch: 'Watch',
    tvRefresh: 'Refresh',
    tvAllLatest: 'All latest videos',
    tvNoNewVideos: 'No new videos yet',
    tvFreshUpdatesCount: (n) => `Fresh updates (${n})`,
    tvEmptyTitle: 'YouTube Clean TV',
    tvLoadingVideos: 'Loading fresh videos…',
    tvLangPrefix: 'Lang',
  },

  es: {
    appName: 'YouTube Limpio',
    searchPlaceholder: 'Buscar',
    searchAria: 'Buscar',
    clear: 'Limpiar',
    save: 'Guardar',
    cancel: 'Cancelar',
    delete: 'Eliminar',
    edit: 'Editar',
    add: 'Añadir',
    added: 'Añadido',
    hide: 'Ocultar',
    show: 'Mostrar',
    create: 'Crear',
    refresh: 'Actualizar',
    close: 'Cerrar',
    all: 'Todo',
    noCategory: 'Sin categoría',
    allCategories: 'Todas las categorías',
    newBadge: 'Nuevo',
    reset: 'Restablecer',
    retry: 'Reintentar',
    copyCmd: 'Copiar comando',
    language: 'Idioma de la interfaz',
    languageDesc: 'Se aplica al instante en toda la aplicación y se guarda en este dispositivo.',
    offlineNotice: 'Sin conexión — mostrando datos guardados',
    justNow: 'ahora mismo',
    yesterday: 'ayer',

    navHome: 'Inicio',
    navUpdates: 'Novedades',
    navUpdatesShort: 'Nuevo',
    navChannels: 'Canales',
    navAdmin: 'Ajustes',
    navAdminShort: 'Admin',
    categoriesTitle: 'Categorías',
    subscriptionsTitle: 'Suscripciones',
    mobileNavAria: 'Navegación móvil',

    menuAria: 'Menú',
    homeAria: 'Ir al inicio',
    manage: 'Gestión',
    installApp: 'Instalar',
    tvMode: 'Modo Android TV',
    tvModeTitle: 'Modo Android TV (control remoto)',
    lightTheme: 'Tema claro',
    darkTheme: 'Tema oscuro',
    profileAria: 'Perfil',
    roleAdmin: 'Administrador',
    roleViewer: 'Solo lectura',
    roleViewerFull: 'Espectador (solo lectura)',
    appsAndBuilds: 'Apps y compilaciones',
    logout: 'Cerrar sesión',

    loginSetupTitle: 'Crear administrador',
    loginTitle: 'Iniciar sesión',
    loginSetupDesc: 'Primer inicio. Configura el usuario y contraseña del administrador; después este formulario se cerrará para siempre.',
    loginDesc: 'YouTube limpio sin Shorts, anuncios, comentarios ni recomendaciones.',
    loginLabel: 'Usuario',
    loginPlaceholder: 'Introduce tu usuario',
    passwordLabel: 'Contraseña',
    passwordPlaceholderSetup: 'Mínimo 6 caracteres',
    passwordPlaceholder: 'Introduce tu contraseña',
    showPassword: 'Mostrar contraseña',
    hidePassword: 'Ocultar contraseña',
    createAdminBtn: 'Crear administrador',
    signInBtn: 'Entrar',
    loginFooterNote: 'Solo el administrador puede crear cuentas.',
    loginError: 'Error de inicio de sesión',
    toggleThemeAria: 'Cambiar tema',

    channelsByCategoryTitle: 'Canales por categoría',
    configure: 'Configurar',
    noChannelsAdmin: 'Aún no hay canales. Abre Ajustes para añadir algunos.',
    noChannelsViewer: 'El administrador aún no ha añadido canales.',
    updatedPrefix: 'Actualizado',
    channelFallback: 'Canal',
    freshUpdatesTitle: 'Novedades recientes',
    newVideosCount: (n) => `Videos nuevos: ${n}`,
    allUpdatesSeen: 'Estás al día con todas las novedades',
    markRead: 'Leído',
    markAllRead: 'Marcar todo leído',
    noNewUpdates: 'No hay novedades sin leer.',
    goToAllVideos: 'Ver todos los videos',
    channelFilterLabel: 'Canal:',
    refreshFeedTitle: 'Actualizar feed',
    fillChannelsTitle: 'Añade tus canales',
    emptyFeedTitle: 'El feed está vacío',
    fillChannelsDesc: 'Las categorías están listas: Tecnología, Ciencia, Ingeniería, Bricolaje / DIY, Historia, Filosofía, Libros. Abre Ajustes para añadir canales.',
    emptyFeedDesc: 'El administrador aún no ha añadido canales a la biblioteca.',
    goToManage: 'Abrir Ajustes',
    searchNoResults: 'No se encontraron videos para tu búsqueda.',
    categoryEmptyAfterFilter: 'No hay videos en esta categoría después del filtrado.',
    newUpdatesSection: 'Nuevas actualizaciones',
    earlierSection: 'Anteriores',
    noticeMarkedRead: 'Todas las novedades marcadas como leídas',
    noticeStatusError: 'No se pudo actualizar el estado',
    noticeAdminCreated: 'Administrador creado. Ya puedes añadir canales.',
    feedLoadError: 'No se pudo cargar el feed',

    adminTitle: 'Ajustes y gestión',
    adminSubtitle: 'Los usuarios normales solo pueden ver los canales seleccionados.',
    tabChannels: 'Canales',
    tabCategories: 'Categorías',
    tabUsers: 'Usuarios',
    tabFilters: 'Filtros',
    tabAbout: 'Acerca de',
    addChannelTitle: 'Añadir canal con categoría',
    addChannelPlaceholder: 'Enlace de YouTube, @handle o UC...',
    channelCategoryAria: 'Categoría del canal',
    suggestTitle: 'Sugerir canales por categoría',
    searchChannelPlaceholder: 'O busca cualquier canal por nombre...',
    findBtn: 'Buscar',
    searchHeader: (q) => `Búsqueda: «${q}»`,
    suggestHeader: (cat, lang) => `Sugerencias para «${cat}» (${lang.toUpperCase()})`,
    willAddTo: (cat) => ` · se añade a «${cat}»`,
    noChannelsFound: 'No se encontró nada — prueba pegando un enlace o @handle',
    nothingForCategory: 'No se encontraron sugerencias para esta categoría',
    addedChannelsTitle: 'Canales añadidos',
    exportBtn: 'Exportar',
    importBtn: 'Importar',
    emptyChannelsList: 'La lista está vacía. Pulsa una categoría arriba para descubrir canales reales de YouTube o pega un enlace.',
    newCategoryPlaceholder: 'Nueva categoría',
    usersCreateTitle: 'Crear nuevo usuario',
    passwordMinPlaceholder: 'Contraseña (mín. 6)',
    usersListTitle: 'Usuarios',
    userDisabled: 'desactivado',
    createdPrefix: 'creado',
    changePassword: 'Cambiar contraseña',
    passwordBtn: 'Contraseña',
    disableBtn: 'Desactivar',
    enableBtn: 'Activar',
    newPasswordPlaceholder: 'Nueva contraseña (mín. 6 caracteres)',
    filterShortsTitle: 'Ocultar Shorts',
    filterShortsDesc: 'Oculta videos verticales para todos los usuarios con caché en SQLite.',
    filterLiveTitle: 'Ocultar directos',
    filterLiveDesc: 'Excluye transmisiones en vivo del feed principal.',
    blockedKeywordsTitle: 'Palabras bloqueadas en títulos',
    blockedKeywordsDesc: 'Los videos con estas palabras (separadas por comas) se excluyen automáticamente.',
    blockedKeywordsPlaceholder: 'anuncio, sorteo, unboxing',
    resetFiltersBtn: 'Restablecer filtros',
    aboutProjectTitle: 'Descripción del proyecto',
    aboutProjectSubtitle: 'Resumen del proyecto en tres idiomas: English, Русский y Español.',
    noticeChannelAdded: 'Canal añadido',
    noticeChannelRemoved: 'Canal eliminado',
    noticeCategoryCreated: 'Categoría creada',
    noticeCategoryRenamed: 'Categoría renombrada',
    noticeCategoryDeleted: 'Categoría eliminada',
    noticeUserCreated: 'Usuario creado',
    noticePasswordUpdated: 'Contraseña actualizada',
    noticeUserDeleted: 'Usuario eliminado',
    noticeFiltersUpdated: 'Filtros actualizados',
    noticeKeywordsSaved: 'Palabras bloqueadas guardadas',
    noticeFiltersReset: 'Filtros restablecidos',
    noticeLanguageChanged: 'Idioma cambiado: Español',
    errJsonArray: 'El archivo debe contener un array JSON de canales',
    errMinPassword: 'La nueva contraseña debe tener al menos 6 caracteres',

    appsModalTitle: 'Apps y compilaciones',
    appsModalDesc: 'Dos APK separados (móvil y Android TV) sin cambio de modo y app de Windows adaptable al tema.',
    openTvMode: 'Abrir modo TV',
    pwaTitle: 'Instalación rápida (PWA)',
    pwaIosDesc: 'Añade el icono a la pantalla de inicio desde «Compartir» en Safari.',
    pwaOtherDesc: 'Se instala directamente en Android y Windows como ventana independiente.',
    installBtn: 'Instalar',
    howToInstall: 'Cómo instalar',
    iosSteps: '1. Pulsa Compartir en Safari. 2. Elige «Añadir a pantalla de inicio».',
    androidMobileTitle: 'Android (móvil) — youtube_clean_mobile.apk',
    androidMobileDesc: 'Proyecto android_mobile/ independiente (ru.cleanyoutube.app_mobile) sin botón TV.',
    androidAtvTitle: 'Android TV — youtube_clean_atv.apk',
    androidAtvDesc: 'Proyecto android_atv/ independiente (ru.cleanyoutube.app_atv) exclusivo para TV.',
    windowsTitle: 'Windows (Instalador y Portátil .exe)',
    windowsDesc: 'Envoltorio Electron: instalador y portátil con marco integrado según el tema claro u oscuro.',

    tvSearch: 'Buscar',
    tvHome: 'Inicio',
    tvUpdates: 'Novedades',
    tvChannels: 'Canales',
    tvExit: 'Vista estándar',
    tvLogout: 'Salir',
    tvSearchPlaceholder: 'Escribe para buscar…',
    tvClear: 'Limpiar',
    tvFound: (n) => `Encontrados: ${n}`,
    tvRecentVideos: 'Videos recientes',
    tvNoChannelsAdmin: 'Aún no hay canales. Añádelos en la vista estándar dentro de Ajustes.',
    tvNoChannelsViewer: 'El administrador aún no ha añadido canales.',
    tvWatch: 'Ver',
    tvRefresh: 'Actualizar',
    tvAllLatest: 'Últimos videos',
    tvNoNewVideos: 'Aún no hay videos nuevos',
    tvFreshUpdatesCount: (n) => `Novedades (${n})`,
    tvEmptyTitle: 'YouTube Limpio TV',
    tvLoadingVideos: 'Cargando videos recientes…',
    tvLangPrefix: 'Idioma',
  },
};

interface I18nContextValue {
  lang: AppLang;
  setLang: (lang: AppLang) => void;
  t: Translations;
  translateCategoryName: (name: string) => string;
  formatRelDate: (isoString: string) => string;
  formatDate: (isoOrTs: string | number) => string;
  pluralChannels: (count: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function loadInitialLang(): AppLang {
  if (typeof window === 'undefined') return 'ru';
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY)?.toLowerCase();
    if (raw === 'en' || raw === 'ru' || raw === 'es') return raw;
  } catch {
    // ignore
  }
  return 'ru';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(loadInitialLang);

  const setLang = (next: AppLang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const value = useMemo<I18nContextValue>(() => {
    const t = TRANSLATIONS[lang];

    const translateCategoryName = (name: string) => {
      const entry = DEFAULT_CATEGORY_MAP[name.trim().toLowerCase()];
      return entry ? entry[lang] : name;
    };

    const formatRelDate = (isoString: string) => {
      const ts = Date.parse(isoString);
      if (!Number.isFinite(ts)) return '';
      const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      if (diffSec < 60) return t.justNow;
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) {
        return lang === 'ru'
          ? `${diffMin} мин назад`
          : lang === 'es'
            ? `hace ${diffMin} min`
            : `${diffMin} min ago`;
      }
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) {
        return lang === 'ru'
          ? `${diffHours} ч назад`
          : lang === 'es'
            ? `hace ${diffHours} h`
            : `${diffHours} hr ago`;
      }
      const diffDays = Math.floor(diffHours / 24);
      if (diffDays === 1) return t.yesterday;
      if (diffDays < 7) {
        return lang === 'ru'
          ? `${diffDays} дн назад`
          : lang === 'es'
            ? `hace ${diffDays} d`
            : `${diffDays} days ago`;
      }
      const diffWeeks = Math.floor(diffDays / 7);
      if (diffWeeks < 5) {
        return lang === 'ru'
          ? `${diffWeeks} нед назад`
          : lang === 'es'
            ? `hace ${diffWeeks} sem`
            : `${diffWeeks} wk ago`;
      }
      const diffMonths = Math.floor(diffDays / 30);
      if (diffMonths < 12) {
        return lang === 'ru'
          ? `${diffMonths} мес назад`
          : lang === 'es'
            ? `hace ${diffMonths} mes${diffMonths === 1 ? '' : 'es'}`
            : `${diffMonths} mo ago`;
      }
      const diffYears = Math.floor(diffDays / 365);
      return lang === 'ru'
        ? `${diffYears} г назад`
        : lang === 'es'
          ? `hace ${diffYears} año${diffYears === 1 ? '' : 's'}`
          : `${diffYears} yr ago`;
    };

    const formatDate = (isoOrTs: string | number) => {
      const date = typeof isoOrTs === 'number' ? new Date(isoOrTs) : new Date(isoOrTs);
      if (Number.isNaN(date.getTime())) return '';
      const locale = lang === 'ru' ? 'ru-RU' : lang === 'es' ? 'es-ES' : 'en-US';
      return date.toLocaleDateString(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    };

    const pluralChannels = (count: number) => {
      if (lang === 'ru') return pluralizeRu(count, 'канал', 'канала', 'каналов');
      if (lang === 'es') return count === 1 ? 'canal' : 'canales';
      return count === 1 ? 'channel' : 'channels';
    };

    return { lang, setLang, t, translateCategoryName, formatRelDate, formatDate, pluralChannels };
  }, [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
