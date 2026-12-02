/**
 * MCC newsletter — the /newsletter listing and the /newsletter/:slug article page.
 *
 * Posts are written in the MCC Portal (Events → Newsletter). The portal only ever
 * returns live posts here: drafts and scheduled posts never leave it, and a
 * scheduled post simply starts appearing once its date passes.
 *
 * Post bodies arrive as HTML the portal has already reduced to an allow-list
 * (paragraphs, headings, lists, quotes, links); sanitizedBody() rebuilds it
 * from the same list again before it touches the page. Everything else —
 * titles, summaries, dates — is set as text.
 */
(function initMccBlog() {
    'use strict';

    const DEFAULT_API_BASE = 'https://lms-system-backend-lake.vercel.app/api';
    const API_BASE = String(window.MCC_NEWSLETTER_API_BASE || window.MCC_ENGAGEMENT_API_BASE || DEFAULT_API_BASE).replace(/\/$/, '');
    const REQUEST_TIMEOUT_MS = 15000;
    const PAGE_SIZE = 12;
    const TIMEZONE = 'America/Vancouver';
    const ACCENTS = ['card-color-1', 'card-color-2', 'card-color-3', 'card-color-4'];

    function language() {
        return document.body?.dataset.lang === 'fr' ? 'fr-CA' : 'en-CA';
    }

    function formatDate(instant) {
        const date = new Date(instant);
        if (Number.isNaN(date.getTime())) return '';
        return date.toLocaleDateString(language(), {
            timeZone: TIMEZONE, year: 'numeric', month: 'long', day: 'numeric',
        });
    }

    function postPath(slug) {
        return `/newsletter/${encodeURIComponent(slug)}`;
    }

    async function getJson(path) {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
        try {
            const response = await fetch(`${API_BASE}${path}`, {
                headers: { Accept: 'application/json' },
                signal: controller?.signal,
            });
            if (response.status === 404) return null;
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return await response.json();
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    // Second line of defence for post bodies. The portal already allow-lists
    // the HTML on every save and every read; this rebuilds it here from the
    // same short list anyway, so a portal bug can never put script, styles,
    // event handlers or unexpected links on the public site. DOMParser builds
    // an inert document: nothing in it runs or loads while it is walked.
    const BODY_TAGS = new Set(['P', 'BR', 'DIV', 'SPAN', 'H2', 'H3', 'H4', 'B', 'STRONG',
        'I', 'EM', 'U', 'UL', 'OL', 'LI', 'A', 'BLOCKQUOTE']);
    const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT',
        'EMBED', 'NOSCRIPT', 'TEXTAREA', 'TITLE', 'SVG', 'MATH']);

    function safeHref(value) {
        try {
            const url = new URL(String(value || ''), window.location.href);
            return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : '';
        } catch (_) { return ''; }
    }

    function copyAllowed(source, target) {
        source.childNodes.forEach((node) => {
            if (node.nodeType === Node.TEXT_NODE) {
                target.appendChild(document.createTextNode(node.textContent));
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            const tag = node.tagName.toUpperCase();
            if (DROP_WITH_CONTENT.has(tag)) return;
            if (!BODY_TAGS.has(tag)) {
                copyAllowed(node, target); // keep the words, lose the element
                return;
            }
            const clean = document.createElement(tag.toLowerCase());
            if (tag === 'A') {
                const href = safeHref(node.getAttribute('href'));
                if (href) clean.setAttribute('href', href);
                const title = node.getAttribute('title');
                if (title) clean.setAttribute('title', title);
            }
            copyAllowed(node, clean);
            target.appendChild(clean);
        });
    }

    function sanitizedBody(html) {
        const fragment = document.createDocumentFragment();
        if (!html || typeof DOMParser !== 'function') return fragment;
        const parsed = new DOMParser().parseFromString(String(html), 'text/html');
        copyAllowed(parsed.body, fragment);
        return fragment;
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    }

    function coverImage(post, className) {
        if (!post.cover_url) return null;
        const img = el('img', className);
        img.src = post.cover_url;
        img.alt = post.cover_alt || '';
        img.loading = 'lazy';
        img.decoding = 'async';
        return img;
    }

    function metaLine(post) {
        const parts = [formatDate(post.publish_at)];
        if (post.reading_minutes) parts.push(`${post.reading_minutes} min read`);
        return parts.filter(Boolean).join(' · ');
    }

    function card(post, index) {
        const article = el('article', 'news-card blog-card');
        const accent = el('div', `news-card-accent ${ACCENTS[index % ACCENTS.length]}`);
        article.appendChild(accent);
        const cover = coverImage(post, 'blog-card-cover');
        if (cover) {
            const link = el('a', 'blog-card-cover-link');
            link.href = postPath(post.slug);
            link.tabIndex = -1;
            link.setAttribute('aria-hidden', 'true');
            link.appendChild(cover);
            article.appendChild(link);
            article.classList.add('has-cover');
        }
        if (post.category) article.appendChild(el('span', 'blog-card-category', post.category));
        article.appendChild(el('div', 'blog-card-date', metaLine(post)));
        const title = el('h2', 'news-card-title');
        const titleLink = el('a', 'blog-card-title-link', post.title);
        titleLink.href = postPath(post.slug);
        title.appendChild(titleLink);
        article.appendChild(title);
        if (post.excerpt) article.appendChild(el('p', 'news-card-preview', post.excerpt));
        const more = el('a', 'news-card-link');
        more.href = postPath(post.slug);
        more.append('Read more ');
        more.appendChild(el('i', 'fas fa-arrow-right'));
        more.setAttribute('aria-label', `Read more: ${post.title}`);
        article.appendChild(more);
        return article;
    }

    function featured(post) {
        const wrap = el('a', 'blog-featured-card');
        wrap.href = postPath(post.slug);
        const cover = coverImage(post, 'blog-featured-cover');
        if (cover) wrap.appendChild(cover);
        const body = el('div', 'blog-featured-body');
        body.appendChild(el('span', 'section-kicker', post.category || 'Featured'));
        body.appendChild(el('h2', 'blog-featured-title', post.title));
        if (post.excerpt) body.appendChild(el('p', 'blog-featured-excerpt', post.excerpt));
        body.appendChild(el('span', 'blog-card-date', metaLine(post)));
        wrap.appendChild(body);
        if (!cover) wrap.classList.add('no-cover');
        return wrap;
    }

    // ─── /newsletter ───
    function initList(listNode) {
        const yearsNode = document.getElementById('blog-years');
        const featuredNode = document.getElementById('blog-featured');
        const moreNode = document.getElementById('blog-more');
        const moreButton = document.getElementById('blog-more-button');
        const state = { year: null, skip: 0, total: 0, rendered: 0, years: null, featuredId: null };

        function setStatus(message) {
            listNode.replaceChildren(el('p', 'blog-status', message));
        }

        function renderYears(years) {
            if (!yearsNode || !years || years.length < 2) return;
            yearsNode.replaceChildren();
            const makeButton = (label, value) => {
                const button = el('button', 'year-btn', label);
                button.type = 'button';
                button.setAttribute('aria-pressed', String(state.year === value));
                if (state.year === value) button.classList.add('active');
                button.addEventListener('click', () => {
                    if (state.year === value) return;
                    state.year = value;
                    renderYears(state.years);
                    load(true);
                });
                return button;
            };
            yearsNode.appendChild(makeButton('All', null));
            years.forEach((year) => yearsNode.appendChild(makeButton(year, year)));
            yearsNode.hidden = false;
        }

        async function load(reset) {
            if (reset) {
                state.skip = 0;
                state.rendered = 0;
                setStatus('Loading posts…');
            }
            moreButton && (moreButton.disabled = true);
            const params = new URLSearchParams({ limit: String(PAGE_SIZE), skip: String(state.skip) });
            if (state.year) params.set('year', state.year);
            let data;
            try {
                data = await getJson(`/public/blog/posts?${params}`);
            } catch (_) {
                setStatus('We could not load the newsletter just now. Please refresh the page in a moment.');
                return;
            }
            const posts = (data && data.posts) || [];
            if (state.years === null) {
                state.years = data?.years || [];
                renderYears(state.years);
            }

            // The featured post (or, failing that, nothing) sits above the
            // grid on the unfiltered first page and is not repeated beneath it.
            if (reset && featuredNode) {
                const top = !state.year ? posts.find((post) => post.featured) : null;
                state.featuredId = top ? top.id : null;
                featuredNode.replaceChildren(...(top ? [featured(top)] : []));
                featuredNode.hidden = !top;
            }

            if (reset) listNode.replaceChildren();
            const visible = posts.filter((post) => post.id !== state.featuredId);
            visible.forEach((post) => listNode.appendChild(card(post, state.rendered++)));
            state.skip += posts.length;
            state.total = data?.total || 0;

            if (!listNode.children.length && !state.featuredId) {
                setStatus(state.year ? `No newsletters from ${state.year} yet.` : 'New issues are on the way. Check back soon.');
            }
            if (moreNode) moreNode.hidden = state.skip >= state.total;
            if (moreButton) moreButton.disabled = false;
        }

        moreButton?.addEventListener('click', () => load(false));
        load(true);
    }

    // ─── /newsletter/:slug ───
    function slugFromLocation() {
        const query = new URLSearchParams(window.location.search).get('slug');
        if (query) return query;
        const match = window.location.pathname.match(/^\/newsletter\/([^/]+)\/?$/);
        return match ? decodeURIComponent(match[1]) : '';
    }

    function setMeta(selector, attr, value) {
        let node = document.head.querySelector(selector);
        if (!node) {
            node = document.createElement('meta');
            const [, key, name] = selector.match(/\[(\w+)="([^"]+)"\]/) || [];
            if (key) node.setAttribute(key, name);
            document.head.appendChild(node);
        }
        node.setAttribute(attr, value);
    }

    function neighbour(label, post, className) {
        const link = el('a', `blog-neighbour ${className}`);
        link.href = postPath(post.slug);
        link.appendChild(el('span', 'blog-neighbour-label', label));
        link.appendChild(el('span', 'blog-neighbour-title', post.title));
        return link;
    }

    async function initArticle(articleNode) {
        const status = document.getElementById('blog-article-status');
        const slug = slugFromLocation();
        const fail = (message) => {
            if (status) status.textContent = message;
            document.title = 'Post not found - Metropolitan Community College';
            setMeta('meta[name="robots"]', 'content', 'noindex');
        };
        if (!slug) { fail('This post could not be found.'); return; }

        let post;
        try {
            post = await getJson(`/public/blog/posts/${encodeURIComponent(slug)}`);
        } catch (_) {
            if (status) status.textContent = 'We could not load this post just now. Please refresh the page in a moment.';
            return;
        }
        if (!post) {
            fail('This post could not be found. It may have moved or been taken down.');
            const back = el('a', 'btn-outline-gold', 'See all newsletters');
            back.href = '/newsletter';
            status?.after(back);
            return;
        }

        const canonical = postPath(post.canonical_slug || post.slug);
        if (window.location.pathname !== canonical && window.history?.replaceState) {
            window.history.replaceState(null, '', canonical);
        }
        document.title = `${post.title} - Metropolitan Community College`;
        if (post.excerpt) {
            setMeta('meta[name="description"]', 'content', post.excerpt);
            setMeta('meta[property="og:description"]', 'content', post.excerpt);
        }
        setMeta('meta[property="og:title"]', 'content', post.title);
        setMeta('meta[property="og:type"]', 'content', 'article');
        if (post.cover_url) setMeta('meta[property="og:image"]', 'content', post.cover_url);

        const header = el('header', 'blog-article-header');
        const back = el('a', 'blog-back');
        back.href = '/newsletter';
        back.appendChild(el('i', 'fas fa-arrow-left'));
        back.append(' All newsletters');
        header.appendChild(back);
        if (post.category) header.appendChild(el('span', 'section-kicker', post.category));
        header.appendChild(el('h1', 'blog-article-title', post.title));
        const meta = el('p', 'blog-article-meta');
        const time = el('time', '', formatDate(post.publish_at));
        time.dateTime = post.publish_at;
        meta.appendChild(time);
        if (post.author_name) meta.append(` · ${post.author_name}`);
        if (post.reading_minutes) meta.append(` · ${post.reading_minutes} min read`);
        header.appendChild(meta);

        const nodes = [header];
        const cover = coverImage(post, 'blog-article-cover');
        if (cover) {
            cover.loading = 'eager';
            const figure = el('figure', 'blog-article-figure');
            figure.appendChild(cover);
            nodes.push(figure);
        }
        const body = el('div', 'blog-article-body');
        body.appendChild(sanitizedBody(post.content_html));
        body.querySelectorAll('a[href^="http"]').forEach((link) => {
            if (link.hostname !== window.location.hostname) {
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
            }
        });
        nodes.push(body);

        if (post.newer || post.older) {
            const nav = el('nav', 'blog-neighbours');
            nav.setAttribute('aria-label', 'More newsletters');
            if (post.older) nav.appendChild(neighbour('Previous issue', post.older, 'older'));
            if (post.newer) nav.appendChild(neighbour('Next issue', post.newer, 'newer'));
            nodes.push(nav);
        }
        articleNode.replaceChildren(...nodes);
    }

    function start() {
        const list = document.getElementById('blog-list');
        if (list) initList(list);
        const article = document.getElementById('blog-article');
        if (article) initArticle(article);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
