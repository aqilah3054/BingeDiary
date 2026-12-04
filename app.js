'use strict';
const API = 'https://api.tvmaze.com';
// Same key as Phase 1: existing watchlists remain compatible.
const STORAGE_KEY = 'bingediary_watchlist_v1';
const THEME_KEY = 'bingediary_theme_v1';
const STATUSES = ['Plan to watch', 'Watching', 'Completed', 'On hold', 'Dropped'];
// Curated search terms, not hardcoded show metadata. TVmaze supplies all records.
// Include a release year for ambiguous titles so a remake is not substituted.
const COLLECTIONS = {
  Korean: [['Queen of Tears',2024],['Lovely Runner',2024],['Moving',2023],['Twinkling Watermelon',2023],['Business Proposal',2022],['Crash Landing on You',2019],['Goblin',2016],['Extraordinary Attorney Woo',2022]],
  Chinese: [['Hidden Love',2023],['Love Like the Galaxy',2022],['When I Fly Towards You',2023],['The Untamed',2019],['Love Between Fairy and Devil',2022],['Till the End of the Moon',2023],['The Double',2024]],
  Japanese: [['Alice in Borderland',2020],['First Love',2022],['Silent',2022],['Midnight Diner',2009],['Unnatural',2018],['MIU404',2020]],
  Anime: [['One Piece',1999],['Attack on Titan',2013],['Demon Slayer',2019],['Jujutsu Kaisen',2020],['Spy x Family',2022],['Frieren',2023],['Haikyu!!',2014]],
  Thai: [['F4 Thailand',2021],['Bad Buddy',2021],['Girl from Nowhere',2018],['2gether',2020],['Not Me',2021],['The Gifted',2018]],
  Malay: [['One Cent Thief',2022],['That Cover Girl',2023],['KL Gangster: Underworld',2018],['Nenek Bongkok Tiga',2023],['Kau vs Aku',2022],['Ejen Ali',2016]],
  Spanish: [['Money Heist',2017],['Elite',2018],['Vis a Vis',2015],['Cable Girls',2017],['The House of Flowers',2018]],
  Turkish: [['The Protector',2018],['Erkenci Kuş',2018],['Kara Sevda',2015],['Şahsiyet',2018],['Yargı',2021]],
  Hindi: [['Sacred Games',2018],['Mirzapur',2018],['Panchayat',2020],['Delhi Crime',2019],['Made in Heaven',2019]],
  Indonesian: [['Gadis Kretek',2023],['Wedding Agreement',2022],['My Lecturer My Husband',2020],['Layangan Putus',2021]],
  French: [['Lupin',2021],['Call My Agent!',2015],['The Bureau',2015],['Marianne',2019]]
};
const CATEGORIES = [
  ['all','All shows',''], ['korean','K-Drama','Korean'], ['chinese','C-Drama','Chinese'],
  ['japanese','J-Drama','Japanese'], ['anime','Anime','Japanese'], ['thai','Thai Drama','Thai'],
  ['malay','Malay Shows','Malay'], ['english','English','English'], ['spanish','Spanish','Spanish'],
  ['turkish','Turkish','Turkish'], ['hindi','Hindi','Hindi'], ['indonesian','Indonesian','Indonesian'], ['french','French','French']
];
const DISCOVERY_LANGUAGES = [...new Set(CATEGORIES.map(c => c[2]).filter(Boolean))];
const state = {
  items: [], favorites: [], loading: false, error: null, storageError: '',
  view: 'discover', query: '', genre: '', language: '', rating: '', sort: 'default', status: '',
  page: 0, hasMore: true, moreLoading: false, moreError: '', requestId: 0,
  detail: { id: null, loading: false, error: '', data: null }, detailRequestId: 0,
  detailCache: {}, international: [], category: 'all', collectionJobs: {}, collectionDone: {}, collectionErrors: {}, seedLoading: false,
  theme: 'dark', recommendation: null, recommendationMessage: '', diaryQuery: '', diarySort: 'updated', journal: {id:null, loading:false, count:null, error:''}, journalRequestId:0, episodeCache:{}
};
const $ = id => document.getElementById(id);
function normalize(show) {
  return {
    id: show.id, name: show.name || 'Untitled',
    genres: Array.isArray(show.genres) ? show.genres : [],
    image: show.image?.medium || '', largeImage: show.image?.original || '',
    rating: show.rating?.average ?? null, year: show.premiered?.slice(0, 4) || 'Unknown year',
    language: normalizeLanguage(show.language), type: show.type || '', url: show.url || '',
    summary: plainText(show.summary), showStatus: show.status || 'Unknown',
    premiered: show.premiered || '', ended: show.ended || '',
    network: show.network?.name || show.webChannel?.name || 'Not listed',
    runtime: show.averageRuntime || show.runtime || null
  };
}
function normalizeLanguage(language) {
  if (['Mandarin','Cantonese','Mandarin Chinese','Cantonese Chinese'].includes(language)) return 'Chinese';
  if (language === 'Bahasa Melayu') return 'Malay';
  if (language === 'Bahasa Indonesia') return 'Indonesian';
  return language || 'Unknown language';
}
// Parse summary as inert text; never inject remote HTML into the page.
function plainText(value) {
  const template = document.createElement('template');
  template.innerHTML = typeof value === 'string' ? value : '';
  return template.content.textContent.trim();
}
// TVmaze permits at least 20 requests / 10 seconds per IP. Space requests
// across browse, search, details and collection loading; retry one HTTP 429.
let nextRequestAt = 0;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function getJSON(endpoint, retry = true) {
  const start = Math.max(Date.now(), nextRequestAt);
  nextRequestAt = start + 600;
  await sleep(Math.max(0, start - Date.now()));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response;
  try {
    response = await fetch(API + endpoint, {signal: controller.signal});
    if (response.status === 429 && retry) {
      nextRequestAt = Math.max(nextRequestAt, Date.now() + 2500);
      return await getJSON(endpoint, false);
    }
    if (response.ok) return await response.json();
  } finally { clearTimeout(timer); }
  if (!response.ok) {
    const error = new Error(response.status === 429 ? 'Too many requests. Wait a few seconds and retry.' : `HTTP error ${response.status}`);
    error.status = response.status;
    throw error;
  }
}
function resetFilters() {
  Object.assign(state, {genre: '', language: '', rating: '', sort: 'default', status: '', category: 'all'});
}
async function fetchShows(query = '') {
  const requestId = ++state.requestId;
  Object.assign(state, {query, loading: true, error: null, items: [], page: 0, hasMore: !query, moreLoading: false, moreError: ''});
  resetFilters(); render();
  try {
    const data = await getJSON(query ? `/search/shows?q=${encodeURIComponent(query)}` : '/shows?page=0');
    if (!Array.isArray(data)) throw new Error('Unexpected API response.');
    if (requestId !== state.requestId) return;
    state.items = (query ? data.map(result => result.show) : data).filter(Boolean).map(normalize);
    state.hasMore = !query && data.length > 0;
    if (!query) seedInternational();
  } catch (error) {
    if (requestId === state.requestId) state.error = `Could not load shows. ${error.message}`;
  } finally {
    if (requestId === state.requestId) { state.loading = false; render(); }
  }
}
// Catalog data is deduplicated by TVmaze ID. Search remains separate and global.
function browseList() {
  return [...new Map([...state.international, ...state.items].map(show => [show.id, show])).values()];
}
function collectionKeys() {
  if (state.category === 'anime') return ['Anime'];
  if (state.category === 'japanese') return ['Japanese'];
  if (state.language === 'Japanese') return ['Japanese','Anime'];
  return COLLECTIONS[state.language] ? [state.language] : [];
}
const titleKey = title => title.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
async function fetchCuratedTitle(key, entry) {
  const [title, year] = entry;
  const data = await getJSON(`/search/shows?q=${encodeURIComponent(title)}`);
  if (!Array.isArray(data)) throw new Error('Unexpected collection response.');
  const language = key === 'Anime' ? 'Japanese' : key;
  const matches = data.map(item => item.show).filter(show => show && normalizeLanguage(show.language) === language && (!year || show.premiered?.startsWith(String(year))) && (key !== 'Anime' || show.type === 'Animation') && (key !== 'Japanese' || show.type === 'Scripted'));
  // Require a matching title (or a longer title containing the requested name),
  // language and release year; skip uncertain matches instead of substituting.
  const aliases = {'Goblin': ['Guardian: The Lonely and Great God'], 'Frieren': ["Frieren: Beyond Journey's End", 'Sousou no Frieren'], 'Attack on Titan':['Shingeki no Kyojin'], 'Demon Slayer':['Kimetsu no Yaiba'], 'Money Heist':['La Casa de Papel'], 'The House of Flowers':['La Casa de las Flores'], 'Cable Girls':['Las Chicas del Cable'], 'Call My Agent!':['Dix pour cent'], 'The Bureau':['Le Bureau des Légendes']};
  const titles = [title, ...(aliases[title] || [])].map(titleKey);
  const show = matches.find(show => titles.includes(titleKey(show.name || ''))) || matches.find(show => titles.some(t => t.length >= 6 && titleKey(show.name || '').startsWith(t)));
  if (show && !state.international.some(item => item.id === show.id)) state.international.push(normalize(show));
  return Boolean(show);
}
async function loadCollection(key, limit = COLLECTIONS[key]?.length || 0) {
  if (!COLLECTIONS[key]) return;
  // Reuse in-flight work; a full collection request can extend a seed request.
  const previous = state.collectionJobs[key];
  if (previous) { await previous; return loadCollection(key, limit); }
  const done = state.collectionDone[key] ||= new Set();
  const pending = COLLECTIONS[key].slice(0, limit).filter(entry => !done.has(entry[0]));
  if (!pending.length) return;
  delete state.collectionErrors[key];
  const job = (async () => {
    let failures = 0;
    for (const entry of pending) {
      try { await fetchCuratedTitle(key, entry); done.add(entry[0]); }
      catch { failures++; }
      if (state.view === 'discover' && !state.query && !$('show-dialog').open) render();
    }
    if (failures) state.collectionErrors[key] = `${failures} request(s) failed. You can retry.`;
  })();
  state.collectionJobs[key] = job;
  render();
  try { await job; }
  finally { delete state.collectionJobs[key]; if (state.view === 'discover' && !state.query && !$('show-dialog').open) render(); }
}
async function seedInternational() {
  if (state.seedLoading) return;
  state.seedLoading = true; render();
  try {
    // One sample from each collection on first browse. More titles load only
    // when a language/category is selected, not hundreds of catalogue pages.
    for (const key of Object.keys(COLLECTIONS)) await loadCollection(key, 1);
  } finally { state.seedLoading = false; if (state.view === 'discover' && !state.query && !$('show-dialog').open) render(); }
}
function selectLanguage(language, category = 'all') {
  state.language = language; state.category = category === 'all' && language && language !== 'Japanese' ? (CATEGORIES.find(c => c[2] === language)?.[0] || 'all') : category; state.genre = '';
  render();
  if (state.view === 'discover' && !state.query) for (const key of collectionKeys()) loadCollection(key);
}
function chooseCategory(category) {
  const config = CATEGORIES.find(item => item[0] === category);
  if (!config) return;
  state.view = 'discover';
  if (state.query) { $('search-input').value = ''; fetchShows(); }
  selectLanguage(config[2], config[0]);
}
async function loadMore() {
  if (state.loading || state.moreLoading || state.query || !state.hasMore) return;
  const requestId = state.requestId, next = state.page + 1;
  state.moreLoading = true; state.moreError = ''; render();
  try {
    const data = await getJSON(`/shows?page=${next}`);
    if (!Array.isArray(data)) throw new Error('Unexpected API response.');
    if (requestId !== state.requestId) return;
    const ids = new Set(state.items.map(show => show.id));
    for (const show of data) if (!ids.has(show.id)) { state.items.push(normalize(show)); ids.add(show.id); }
    state.page = next; state.hasMore = data.length > 0;
  } catch (error) {
    if (requestId !== state.requestId) return;
    if (error.status === 404) state.hasMore = false;
    else state.moreError = `Could not load more shows. ${error.message}`;
  } finally {
    if (requestId === state.requestId) { state.moreLoading = false; render(); }
  }
}
function loadFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(saved) || !saved.every(item => item && Number.isInteger(item.id) && typeof item.name === 'string' && Array.isArray(item.genres) && STATUSES.includes(item.status))) throw new Error('Invalid saved watchlist');
    state.favorites = saved;
  } catch { state.favorites = []; state.storageError = 'Saved watchlist could not be loaded.'; }
}
function saveFavorites() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.favorites)); state.storageError = ''; }
  catch { state.storageError = 'Changes could not be saved to this browser.'; }
}
function findShow(id) {
  return state.detailCache[id] || state.international.find(item => item.id === id) || state.items.find(item => item.id === id) || state.favorites.find(item => item.id === id) || (state.recommendation?.id === id ? state.recommendation : null);
}
function addFavorite(id) {
  const show = findShow(id);
  if (!show || state.favorites.some(item => item.id === id)) return;
  const {cast, ...record} = show;
  state.favorites.push({...record, status: 'Plan to watch'}); saveFavorites(); render();
}
function removeFavorite(id) {
  const saved = state.favorites.find(item => item.id === id);
  if (saved?.diary && !window.confirm('Remove this show and its saved diary entry? This cannot be undone.')) return;
  state.favorites = state.favorites.filter(item => item.id !== id); saveFavorites(); render();
}
function updateStatus(id, status) {
  const show = state.favorites.find(item => item.id === id);
  if (!show || !STATUSES.includes(status)) return;
  show.status = status; saveFavorites(); render();
}
async function openDetails(id) {
  const show = findShow(id);
  if (!show) return;
  const requestId = ++state.detailRequestId;
  const cached = state.detailCache[id];
  state.detail = {id, loading: !cached, error: '', data: cached || show};
  render();
  if (!$('show-dialog').open) $('show-dialog').showModal();
  if (cached) return;
  try {
    const data = await getJSON(`/shows/${id}?embed=cast`);
    if (data.id !== id) throw new Error('Unexpected show details.');
    if (requestId !== state.detailRequestId) return;
    const detail = {...normalize(data), cast: (Array.isArray(data._embedded?.cast) ? data._embedded.cast : []).slice(0, 12).map(entry => ({name: entry.person?.name || 'Unknown', character: entry.character?.name || '', image: entry.person?.image?.medium || ''}))};
    state.detailCache[id] = detail; state.detail.data = detail;
  } catch (error) {
    if (requestId === state.detailRequestId) state.detail.error = `Additional details unavailable. ${error.message}`;
  } finally {
    if (requestId === state.detailRequestId) { state.detail.loading = false; render(); }
  }
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function safeHttps(value) {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; }
}
function poster(show, className = 'poster') {
  const url = safeHttps(show.image);
  if (!url) return element('div', 'No poster available', `${className} placeholder`);
  const img = element('img', undefined, className);
  img.src = url; img.alt = `${show.name} poster`; img.loading = 'lazy';
  img.addEventListener('error', () => img.replaceWith(element('div', 'No poster available', `${className} placeholder`)), {once: true});
  return img;
}
function actionButton(text, action, id, className = '') {
  const button = element('button', text, className); button.type = 'button'; button.dataset.action = action; button.dataset.id = id; return button;
}
function saveButton(show) {
  const saved = state.favorites.some(item => item.id === show.id);
  return actionButton(saved ? 'Remove from watchlist' : '+ Add to watchlist', saved ? 'remove' : 'add', show.id, saved ? '' : 'primary');
}
function statusSelect(show) {
  const saved = state.favorites.find(item => item.id === show.id);
  if (!saved) return null;
  const select = element('select'); select.dataset.action = 'status'; select.dataset.id = show.id;
  select.setAttribute('aria-label', `Watching status for ${show.name}`);
  STATUSES.forEach(status => select.add(new Option(status, status))); select.value = saved.status; return select;
}
function showCard(show) {
  const card = element('article', undefined, 'show'); card.append(poster(show));
  const content = element('div', undefined, 'content');
  content.append(element('h3', show.name), element('p', `★ ${show.rating ?? 'Not rated'} · ${show.year}`), element('p', `${show.language} · ${show.genres.join(', ') || 'No genre'}`));
  content.append(actionButton('View details', 'details', show.id));
  const status = state.view === 'watchlist' ? statusSelect(show) : null;
  if (status) { content.append(status); if (show.diary) content.append(progressSummary(show.diary)); content.append(actionButton(show.diary ? 'Edit diary' : '+ Write diary', 'journal', show.id)); }
  content.append(saveButton(show)); card.append(content); return card;
}
function renderFeatured(visible) {
  const area = $('featured');
  const show = state.view === 'discover' && !state.query && !state.loading && !state.error ? [...visible].filter(item => item.image && item.summary && item.rating != null).sort((a,b) => b.rating-a.rating)[0] : null;
  area.hidden = !show; area.replaceChildren();
  if (!show) return;
  const content = element('div', undefined, 'feature-content');
  content.append(element('p', 'FEATURED · TOP RATED FROM LOADED SHOWS', 'eyebrow'), element('h2', show.name), element('p', `★ ${show.rating} · ${show.year} · ${show.genres.join(' / ')}`), element('p', show.summary, 'feature-summary'));
  const actions = element('div', undefined, 'actions'); actions.append(actionButton('View details', 'details', show.id, 'primary'), saveButton(show)); content.append(actions);
  area.append(poster(show, 'feature-poster'), content);
}
function renderDetails() {
  const {data, loading, error} = state.detail;
  if (!data) return;
  $('detail-title').textContent = data.name;
  const body = $('detail-body'); body.replaceChildren();
  const top = element('div', undefined, 'detail-layout'); top.append(poster(data, 'detail-poster'));
  const info = element('div', undefined, 'detail-info');
  info.append(element('p', `★ ${data.rating ?? 'Not rated'} · ${data.year} · ${data.language}`), element('p', data.genres.join(' · ') || 'No genre listed'), element('p', [data.showStatus, data.network, data.runtime ? `${data.runtime} min / episode` : ''].filter(Boolean).join(' · ')));
  info.append(element('h3', 'Synopsis'), element('p', data.summary || 'No synopsis available.'));
  const actions = element('div', undefined, 'actions'); actions.append(saveButton(data)); const status = statusSelect(data); if (status) { actions.append(status); actions.append(actionButton('My diary entry', 'journal', data.id)); } info.append(actions);
  const link = safeHttps(data.url); if (link) { const a = element('a', 'More information on TVmaze ↗'); a.href = link; a.target = '_blank'; a.rel = 'noopener noreferrer'; info.append(a); }
  top.append(info); body.append(top);
  if (loading) body.append(element('p', 'Loading additional details and cast…'));
  else if (error) body.append(element('p', error, 'error'), actionButton('Retry details', 'details', data.id));
  else {
    body.append(element('h3', 'Main cast'));
    const cast = element('div', undefined, 'cast-grid');
    for (const person of data.cast || []) {
      const item = element('div', undefined, 'cast-person'); item.append(poster(person, 'cast-photo'), element('strong', person.name), element('small', person.character || 'Character not listed')); cast.append(item);
    }
    body.append(cast.children.length ? cast : element('p', 'No cast information available.'));
  }
}
function filterOptions(id, label, values, selected) {
  const all = [...new Set([...values, selected].filter(Boolean))].sort();
  $(id).replaceChildren(new Option(label, ''), ...all.map(value => new Option(value, value)));
  $(id).value = all.includes(selected) ? selected : '';
}
// All UI output is derived from one centralized state via render().
function render() {
  const diaryView = state.view === 'diary';
  const statsView = state.view === 'statistics';
  $('statistics-tab').setAttribute('aria-pressed', String(statsView));
  $('analytics').hidden = !statsView;
  $('catalogue-section').hidden = statsView;
  $('hero').hidden = statsView;
  $('quick-stats').hidden = statsView;
  $('analytics-storage-message').hidden = !statsView || !state.storageError;
  $('analytics-storage-message').textContent = state.storageError;
  renderTheme();
  renderRecommendation();
  if (statsView) renderAnalytics();
  $('diary-tools').hidden = !diaryView; $('discovery-filters').hidden = diaryView;
  $('diary-count').textContent = state.favorites.filter(show => show.diary).length;
  $('diary-tab').setAttribute('aria-pressed', String(diaryView));
  const browsing = state.view === 'discover' && !state.query;
  const list = state.view === 'discover' ? (browsing ? browseList() : state.items) : state.favorites;
  filterOptions('genre-filter', 'All genres', list.flatMap(show => show.genres), state.genre);
  filterOptions('language-filter', 'All languages', [...list.map(show => show.language), ...(browsing ? DISCOVERY_LANGUAGES : [])], state.language);
  $('rating-filter').value = state.rating; $('sort-filter').value = state.sort;
  $('status-filter-label').hidden = state.view !== 'watchlist'; $('status-filter').value = state.status;
  const genre = state.genre, language = state.language;
  const visible = list.filter(show => (!genre || show.genres.includes(genre)) && (!language || show.language === language) && (!browsing || state.category !== 'anime' || show.type === 'Animation') && (!browsing || state.category !== 'japanese' || show.type === 'Scripted') && (!state.rating || (show.rating != null && show.rating >= Number(state.rating))) && (state.view !== 'watchlist' || !state.status || show.status === state.status));
  if (state.sort === 'rating') visible.sort((a,b) => (b.rating ?? -1) - (a.rating ?? -1));
  if (state.sort === 'year') visible.sort((a,b) => (Number(b.year)||0) - (Number(a.year)||0));
  if (state.sort === 'name') visible.sort((a,b) => a.name.localeCompare(b.name));
  $('saved-count').textContent = state.favorites.length;
  for (const [id, status] of [['planned-count','Plan to watch'], ['watching-count','Watching'], ['completed-count','Completed']]) $(id).textContent = state.favorites.filter(item => item.status === status).length;
  $('discover-tab').setAttribute('aria-pressed', String(state.view === 'discover')); $('watchlist-tab').setAttribute('aria-pressed', String(state.view === 'watchlist'));
  $('section-title').textContent = state.view === 'watchlist' ? 'My Watchlist' : state.query ? `Results for “${state.query}”` : 'Discover shows';
  const busy = state.view === 'discover' && state.loading, error = state.view === 'discover' && state.error;
  $('status-message').classList.toggle('error', Boolean(error || (state.view === 'discover' && state.moreError)));
  $('status-message').textContent = busy ? 'Loading shows…' : error || (visible.length ? `${visible.length} of ${list.length} ${state.view === 'discover' && !state.query ? 'loaded shows' : 'shows'}` : 'No matching shows. Try another search or clear filters.') + (state.view === 'discover' && state.moreError ? ` · ${state.moreError}` : '');
  $('storage-message').textContent = state.storageError;
  $('discovery-categories').hidden = state.view !== 'discover';
  for (const button of $('category-list').querySelectorAll('button')) button.setAttribute('aria-pressed', String(!state.query && state.category === button.dataset.category && (state.category !== 'all' || !state.language)));
  const keys = browsing ? collectionKeys() : [];
  const pending = keys.some(key => state.collectionJobs[key]);
  const collectionFailed = keys.some(key => state.collectionErrors[key]);
  const allFailed = browsing && !state.language && Object.keys(state.collectionErrors).length > 0;
  const info = $('collection-message');
  info.hidden = !browsing;
  info.textContent = pending ? 'Fetching more titles for this collection from TVmaze…' : collectionFailed ? 'Some collection titles could not be loaded. Use Retry collection or search by title.' : state.seedLoading && !state.language ? 'Adding international titles to Discover…' : allFailed ? 'Some international titles could not be loaded. Select a language to retry.' : 'International selections + loaded TVmaze catalogue. Search by title to find more shows; loading more catalogue pages may not add titles in the selected language.';
  $('retry-collection').hidden = !collectionFailed || pending;
  if (!busy && !error && pending && !visible.length) $('status-message').textContent = 'Loading shows for this collection…';
  if (!diaryView && !statsView) $('results-grid').replaceChildren(...(busy || error ? [] : visible.map(showCard)));
  const more = $('load-more'); more.hidden = state.view !== 'discover' || Boolean(state.query || busy || error || !state.hasMore); more.disabled = state.moreLoading; more.textContent = state.moreLoading ? 'Loading more…' : state.moreError ? 'Retry loading more' : state.language ? 'Load more catalogue shows' : 'Load more shows';
  if (diaryView) renderDiary();
  else $('results-grid').classList.remove('diary-grid');
  renderFeatured(visible); renderDetails(); renderJournalMeta();
}
function handleAction(event) {
  const button = event.target.closest('button[data-action]'); if (!button) return;
  const id = Number(button.dataset.id);
  if (button.dataset.action === 'details') openDetails(id);
  if (button.dataset.action === 'add') addFavorite(id);
  if (button.dataset.action === 'remove') removeFavorite(id);
  if (button.dataset.action === 'journal') openJournal(id);
  if (button.dataset.action === 'delete-journal') deleteJournal(id);
}
function handleStatus(event) { if (event.target.dataset.action === 'status') updateStatus(Number(event.target.dataset.id), event.target.value); }
function setupEventListeners() {
  $('search-form').addEventListener('submit', event => { event.preventDefault(); state.view = 'discover'; fetchShows($('search-input').value.trim()); });
  $('reset-btn').addEventListener('click', () => { $('search-input').value = ''; state.view = 'discover'; fetchShows(); });
  for (const view of ['discover','watchlist','diary','statistics']) $(`${view}-tab`).addEventListener('click', () => { state.view = view; resetFilters(); render(); });
  for (const name of ['genre','rating','sort','status']) $(`${name}-filter`).addEventListener('change', event => { state[name] = event.target.value; render(); });
  $('language-filter').addEventListener('change', event => selectLanguage(event.target.value));
  for (const [key, label] of CATEGORIES) {
    const button = element('button', label); button.type = 'button'; button.dataset.category = key;
    $('category-list').append(button);
  }
  $('category-list').addEventListener('click', event => { const button = event.target.closest('button[data-category]'); if (button) chooseCategory(button.dataset.category); });
  $('retry-collection').addEventListener('click', () => { for (const key of collectionKeys()) loadCollection(key); });
  $('status-filter').append(...STATUSES.map(status => new Option(status,status)));
  $('clear-filters').addEventListener('click', () => { resetFilters(); render(); });
  $('load-more').addEventListener('click', loadMore);
  for (const id of ['results-grid','featured','detail-body']) { $(id).addEventListener('click', handleAction); $(id).addEventListener('change', handleStatus); }
  setupJournalListeners();
  $('theme-toggle').addEventListener('click', toggleTheme);
  $('surprise-btn').addEventListener('click', surpriseMe);
  $('recommendation-result').addEventListener('click', handleAction);
  $('analytics-content').addEventListener('click', handleAction);
  $('analytics-watchlist').addEventListener('click', () => {state.view='watchlist';resetFilters();render();});
  $('close-dialog').addEventListener('click', () => $('show-dialog').close());
  $('show-dialog').addEventListener('close', () => { ++state.detailRequestId; state.detail = {id:null,loading:false,error:'',data:null}; render(); });
  $('show-dialog').addEventListener('click', event => { if (event.target === $('show-dialog')) { const rect = $('show-dialog').getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('show-dialog').close(); } });
}

// Phase 3: one diary entry per saved show; old watchlists need no migration.
function progressSummary(diary) {
  const watched = diary.watched || 0, total = diary.total;
  const wrap = element('div', undefined, 'entry-progress');
  wrap.append(element('p', total ? `${watched} / ${total} episodes · ${Math.round(watched/total*100)}%` : `${watched} episodes watched · total unknown`));
  if (total) { const bar = element('progress'); bar.max = total; bar.value = watched; bar.setAttribute('aria-label','Episode progress'); wrap.append(bar); }
  return wrap;
}
function diaryCard(show) {
  const d = show.diary, card = element('article', undefined, 'diary-card');
  card.append(poster(show, 'diary-poster'));
  const body = element('div', undefined, 'diary-content');
  body.append(element('p', show.status, 'eyebrow'), element('h3', show.name), element('p', d.rating ? `Your rating: ★ ${d.rating}/10` : 'Not rated yet', 'personal-rating'), progressSummary(d));
  if (d.start || d.finish) body.append(element('p', [d.start ? `Started ${d.start}` : '', d.finish ? `Completed ${d.finish}` : ''].filter(Boolean).join(' · ')));
  if (d.review) body.append(element('h4','My review'),element('p',d.review,'diary-text'));
  if (d.notes) body.append(element('h4','My notes'),element('p',d.notes,'diary-text'));
  if (d.updatedAt) body.append(element('small', `Updated ${new Date(d.updatedAt).toLocaleDateString()}`));
  const actions = element('div', undefined, 'actions'); actions.append(actionButton('Edit diary','journal',show.id,'primary'), actionButton('View details','details',show.id),actionButton('Delete entry','delete-journal',show.id)); body.append(actions);card.append(body);return card;
}
function renderDiary() {
  const all = state.favorites.filter(show => show.diary);
  const query = state.diaryQuery.trim().toLowerCase();
  const visible = all.filter(show => [show.name,show.diary.review,show.diary.notes].some(value => String(value || '').toLowerCase().includes(query)));
  visible.sort((a,b) => state.diarySort === 'rating' ? (b.diary.rating||0)-(a.diary.rating||0) : state.diarySort === 'name' ? a.name.localeCompare(b.name) : String(b.diary.updatedAt||'').localeCompare(String(a.diary.updatedAt||'')));
  $('section-title').textContent = 'My Diary';
  $('status-message').classList.remove('error');
  $('status-message').textContent = !all.length ? 'Your diary is empty. Save a show to My Watchlist and choose Write diary.' : !visible.length ? 'No diary entries match your search.' : `${visible.length} of ${all.length} diary entries`;
  const grid = $('results-grid');grid.classList.add('diary-grid');grid.replaceChildren(...visible.map(diaryCard));
}
function openJournal(id) {
  const show = state.favorites.find(item => item.id === id); if (!show) return;
  if ($('show-dialog').open) $('show-dialog').close();
  ++state.journalRequestId;
  state.journal = {id,loading:false,count:state.episodeCache[id] ?? null,error:''};
  const d = show.diary || {};
  $('journal-title').textContent = show.name;
  $('journal-show-info').textContent = `${show.language || ''} · ${show.year || ''} · TVmaze rating ${show.rating ?? 'Not rated'}`;
  $('journal-status').value = show.status;
  $('journal-rating').value = d.rating ?? '';
  $('journal-watched').value = d.watched ?? 0;
  $('journal-total').value = d.total ?? '';
  $('journal-start').value = d.start || '';
  $('journal-finish').value = d.finish || '';
  $('journal-review').value = d.review || '';
  $('journal-notes').value = d.notes || '';
  $('journal-error').textContent = '';
  updateJournalProgress();renderJournalMeta();
  $('journal-dialog').showModal();
}
function updateJournalProgress() {
  const watched = Number($('journal-watched').value) || 0, total = Number($('journal-total').value) || 0;
  $('journal-progress-text').textContent = total > 0 ? `${watched} / ${total} episodes · ${Math.round(watched/total*100)}%` : `${watched} episodes watched`;
  const bar = $('journal-progress-bar');bar.hidden = total <= 0;bar.value = total > 0 ? Math.min(100,Math.max(0,watched/total*100)) : 0;
}
function renderJournalMeta() {
  const j = state.journal; if (j.id == null) return;
  $('fetch-episodes').disabled = j.loading;
  $('episode-info').textContent = j.loading ? 'Fetching episode information…' : j.error || (j.count != null ? `${j.count} regular episodes listed by TVmaze (may include upcoming episodes; not necessarily the final total).` : 'Look up listed regular episodes, or enter a total manually.');
  $('use-episodes').hidden = j.loading || !j.count;
}
async function fetchEpisodes() {
  const id = state.journal.id; if (id == null || state.journal.loading) return;
  const token = ++state.journalRequestId;
  state.journal.loading = true; state.journal.error = ''; render();
  try {
    const data = await getJSON(`/shows/${id}/episodes`);
    if (!Array.isArray(data)) throw new Error('Unexpected episode response');
    const count = data.length;state.episodeCache[id] = count;
    if (token !== state.journalRequestId) return;
    state.journal.count = count;
  } catch (error) { if (token === state.journalRequestId) state.journal.error = `Episode information unavailable. Enter a total manually or retry. (${error.message})`; }
  finally { if (token === state.journalRequestId) { state.journal.loading = false; render(); } }
}
function saveJournal(event) {
  event.preventDefault();
  const show = state.favorites.find(item => item.id === state.journal.id); if (!show) return;
  const watched = Number($('journal-watched').value), total = $('journal-total').value === '' ? null : Number($('journal-total').value);
  const start = $('journal-start').value, finish = $('journal-finish').value, status = $('journal-status').value;
  const rating = $('journal-rating').value === '' ? null : Number($('journal-rating').value);
  const error = $('journal-error');
  if (!Number.isInteger(watched) || watched < 0 || watched > 100000 || (total !== null && (!Number.isInteger(total) || total < 1 || total > 100000 || watched > total))) { error.textContent = 'Enter valid episode counts. Episodes watched cannot exceed the total.'; return; }
  if (start && finish && finish < start) { error.textContent = 'Completion date cannot be before the start date.'; return; }
  if (!STATUSES.includes(status) || (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 10))) {error.textContent = 'Select a valid status and rating.'; return;}
  show.status = status;
  show.diary = {rating, watched,total,start,finish,review:$('journal-review').value.trim(),notes:$('journal-notes').value.trim(),updatedAt:new Date().toISOString()};
  saveFavorites();$('journal-dialog').close();state.view = 'diary';state.diaryQuery = '';$('diary-search').value = '';resetFilters();render();
}
function deleteJournal(id) {
  const show = state.favorites.find(item => item.id === id);
  if (!show?.diary || !window.confirm('Delete this diary entry? The show will remain in your watchlist.')) return;
  delete show.diary;saveFavorites();render();
}
function setupJournalListeners() {
  $('journal-status').append(...STATUSES.map(status => new Option(status,status)));
  $('journal-rating').append(...Array.from({length:10},(_,i)=>new Option(`${i+1}/10`,String(i+1))));
  $('diary-search').addEventListener('input',event => {state.diaryQuery=event.target.value;render();});
  $('diary-sort').addEventListener('change',event => {state.diarySort=event.target.value;render();});
  $('diary-watchlist').addEventListener('click',()=>{state.view='watchlist';resetFilters();render();});
  $('journal-form').addEventListener('submit',saveJournal);
  for (const id of ['journal-watched','journal-total']) $(id).addEventListener('input',updateJournalProgress);
  $('fetch-episodes').addEventListener('click',fetchEpisodes);
  $('use-episodes').addEventListener('click',()=>{if(state.journal.count>0){$('journal-total').value=state.journal.count;updateJournalProgress();}});
  for (const id of ['close-journal','cancel-journal']) $(id).addEventListener('click',()=>$('journal-dialog').close());
  $('journal-dialog').addEventListener('close',()=>{++state.journalRequestId;state.journal={id:null,loading:false,count:null,error:''};render();});
}


// Phase 4: analytics are derived, not duplicated in storage.
function loadTheme() {
  try { const theme=localStorage.getItem(THEME_KEY); if (theme==='light'||theme==='dark') state.theme=theme; } catch { /* use default */ }
}
function renderTheme() {
  document.documentElement.dataset.theme=state.theme;
  $('theme-toggle').textContent=state.theme==='dark'?'☀ Light mode':'☾ Dark mode';
  $('theme-toggle').setAttribute('aria-pressed',String(state.theme==='light'));
}
function toggleTheme() {
  state.theme=state.theme==='dark'?'light':'dark';
  try {localStorage.setItem(THEME_KEY,state.theme);} catch {state.storageError='Theme preference could not be saved to this browser.';}
  render();
}
function tally(values) {
  const counts=new Map();
  for(const value of values) if(value) counts.set(value,(counts.get(value)||0)+1);
  return [...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
}
function calculateAnalytics() {
  const saved=state.favorites, entries=saved.filter(s=>s.diary);
  const rated=entries.filter(s=>Number.isFinite(s.diary.rating)&&s.diary.rating>=1&&s.diary.rating<=10);
  const watched=s=>Number.isFinite(s.diary?.watched)&&s.diary.watched>0?s.diary.watched:0;
  const started=saved.filter(s=>watched(s)>0||['Watching','Completed','On hold','Dropped'].includes(s.status));
  const timed=entries.filter(s=>watched(s)>0&&Number.isFinite(s.runtime)&&s.runtime>0);
  const count=entries.reduce((n,s)=>n+watched(s),0);
  return {saved:saved.length, entries:entries.length, completed:saved.filter(s=>s.status==='Completed').length,
    episodes:count, timedEpisodes:timed.reduce((n,s)=>n+watched(s),0), minutes:timed.reduce((n,s)=>n+watched(s)*s.runtime,0),
    mean:rated.length?rated.reduce((n,s)=>n+s.diary.rating,0)/rated.length:null, rated:rated.length,
    statuses:STATUSES.map(status=>[status,saved.filter(s=>s.status===status).length]),
    genres:tally(started.flatMap(s=>[...new Set(s.genres)])), languages:tally(saved.map(s=>s.language||'Unknown language')),
    top:[...rated].sort((a,b)=>b.diary.rating-a.diary.rating||a.name.localeCompare(b.name)).slice(0,5)};
}
const formatNumber=n=>n.toLocaleString();
function metric(label,value,note) {
  const card=element('article',undefined,'metric');card.append(element('p',label),element('strong',String(value)),element('small',note));return card;
}
function chartCard(title,description) {
  const card=element('article',undefined,'chart-card');card.append(element('h3',title),element('p',description,'chart-description'));return card;
}
function barChart(title,description,rows,empty) {
  const card=chartCard(title,description);
  if(!rows.length){card.append(element('p',empty,'chart-empty'));return card;}
  const list=element('div',undefined,'chart-bars');const max=Math.max(1,...rows.map(r=>r[1]));
  for(const [label,count] of rows.slice(0,8)){
    const row=element('div',undefined,'chart-row'), heading=element('div',undefined,'chart-label');
    heading.append(element('span',label),element('strong',formatNumber(count)));
    const track=element('div',undefined,'chart-track'), fill=element('div',undefined,'chart-fill');fill.style.width=`${count/max*100}%`;track.setAttribute('aria-hidden','true');track.append(fill);row.append(heading,track);list.append(row);
  }
  card.append(list);return card;
}
function statusChart(a) {
  const card=chartCard('Watching breakdown','All shows in your watchlist, grouped by status.');
  const colors=['var(--status-plan)','var(--status-watching)','var(--status-completed)','var(--status-hold)','var(--status-dropped)'];
  let cursor=0;const segments=a.statuses.map(([,count],i)=>{const start=cursor;cursor+=a.saved?count/a.saved*100:0;return `${colors[i]} ${start}% ${cursor}%`;});
  const layout=element('div',undefined,'status-layout');const donut=element('div',undefined,'status-donut');donut.setAttribute('aria-hidden','true');
  donut.style.background=a.saved?`conic-gradient(${segments.join(',')})`:'var(--line)';
  const center=element('div',undefined,'donut-center');center.append(element('strong',formatNumber(a.saved)),element('span','Saved shows'));donut.append(center);
  const legend=element('div',undefined,'status-legend');a.statuses.forEach(([label,count],i)=>{const row=element('div',undefined,'legend-row'), swatch=element('span',undefined,'legend-swatch');swatch.style.background=colors[i];swatch.setAttribute('aria-hidden','true');row.append(swatch,element('span',label),element('strong',String(count)));legend.append(row);});
  layout.append(donut,legend);card.append(layout);return card;
}
function renderAnalytics() {
  const a=calculateAnalytics(), root=$('analytics-content');root.replaceChildren();
  if(!a.saved) root.append(element('p','Your statistics will appear as you save shows and write diary entries. Start with Discover or My Watchlist.','analytics-empty'));
  const metrics=element('div',undefined,'metric-grid');
  const rounded=Math.round(a.minutes), duration=a.timedEpisodes?`${formatNumber(Math.floor(rounded/60))}h ${rounded%60}m`:'—';
  metrics.append(metric('Saved shows',formatNumber(a.saved),`${a.entries} diary ${a.entries===1?'entry':'entries'}`),metric('Completed shows',formatNumber(a.completed),`${a.saved?Math.round(a.completed/a.saved*100):0}% of your saved shows`),metric('Episodes watched',formatNumber(a.episodes),'Recorded in your diary'),metric('Estimated watch time',duration,`${formatNumber(a.timedEpisodes)} of ${formatNumber(a.episodes)} recorded episodes have runtime data`),metric('Average personal rating',a.mean===null?'—':`${a.mean.toFixed(1)}/10`,`${a.rated} personally rated ${a.rated===1?'show':'shows'}`),metric('Diary entries',formatNumber(a.entries),'Your reviews and viewing progress'));
  const charts=element('div',undefined,'analytics-charts');charts.append(statusChart(a),barChart('Genres you watch','Up to 8 genres among shows started or previously watched (a show can have several).',a.genres,'Start watching a show to see genre counts.'),barChart('Languages in your collection','Up to 8 languages across saved shows.',a.languages,'Save shows to see your language breakdown.'));
  const top=chartCard('Your highest-rated shows','Up to five shows ranked by your personal diary ratings.');
  if(!a.top.length)top.append(element('p','Rate a show in My Diary to build your favourites list.','chart-empty'));
  else for(const show of a.top){const row=element('div',undefined,'top-show');row.append(poster(show,'top-poster'));const info=element('div',undefined,'top-show-info');info.append(element('strong',show.name),element('span',`${show.language} · ${show.year}`));row.append(info,element('strong',`★ ${show.diary.rating}/10`,'top-score'),actionButton('Details','details',show.id));top.append(row);}
  charts.append(top);root.append(metrics,charts,element('p','Statistics describe the data you record, not automatic streaming history. Watch time uses TVmaze average or listed episode runtime × recorded episodes; missing runtimes are excluded. Genre counts are not episode counts.','analytics-note'));
}
function surpriseMe() {
  const saved=new Set(state.favorites.map(s=>s.id));
  const pool=browseList().filter(s=>!saved.has(s.id));
  const alternatives=pool.filter(s=>s.id!==state.recommendation?.id);
  const candidates=alternatives.length?alternatives:pool;
  state.recommendation=candidates.length?candidates[Math.floor(Math.random()*candidates.length)]:null;
  state.recommendationMessage=candidates.length?'': 'No unsaved shows are loaded. Browse or load more shows in Discover, then try again.';
  render();
}
function renderRecommendation() {
  const area=$('recommendation');area.hidden=!['discover','statistics'].includes(state.view);
  if(area.hidden)return;
  const root=$('recommendation-result');root.replaceChildren();
  const show=state.recommendation;
  if(!show){if(state.recommendationMessage)root.append(element('p',state.recommendationMessage));return;}
  const row=element('article',undefined,'recommendation-show');row.append(poster(show,'recommendation-poster'));
  const info=element('div',undefined,'recommendation-info');info.append(element('h3',show.name),element('p',`${show.language} · ${show.year} · TVmaze ★ ${show.rating??'Not rated'}`),element('p',show.summary||'No synopsis available.','feature-summary'));
  const actions=element('div',undefined,'actions');actions.append(actionButton('View details','details',show.id),saveButton(show));info.append(actions);row.append(info);root.append(row);
}

function init() { setupEventListeners(); loadFavorites(); loadTheme(); render(); fetchShows(); }
init();
