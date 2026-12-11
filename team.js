/**
 * The MCC Team — the people on the About page (#leadership), in groups.
 *
 * Staff edit the team in the MCC Portal (Website Content → MCC Team), groups
 * included. This script reads the visible people from the portal's public
 * endpoint and draws one block per group, stacked in the order staff set;
 * a group with nobody visible in it is left out. The HTML already carries the
 * team as it was when the page was last published, so a visitor still sees it
 * if the portal cannot be reached.
 *
 * Every value from the portal is set as text, never as HTML. A job title or bio
 * with a French version shows it when the visitor switches to French, and the
 * cards are redrawn when they switch back.
 *
 * Loads as a plain browser script and as a CommonJS module, so the pure helpers
 * can be tested with `node --test` without a DOM.
 */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root && root.document) api.start(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTeam() {
    'use strict';

    const DEFAULT_API_BASE = 'https://lms-system-backend-lake.vercel.app/api';
    const REQUEST_TIMEOUT_MS = 15000;
    // Bios longer than this start folded to a few lines, with a "Read more" button.
    const FOLD_AFTER_CHARS = 320;

    const COPY = {
        en: { more: 'Read more', less: 'Show less' },
        fr: { more: 'Lire la suite', less: 'Réduire' },
    };

    function initials(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return '';
        const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
        return `${parts[0][0]}${last}`.toUpperCase();
    }

    function paragraphs(text) {
        return String(text || '').split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
    }

    /** What each group shows in a language: French where given, English otherwise. */
    function groupsFor(data, lang) {
        const fr = lang === 'fr';
        const pick = (en, french) => (fr && french ? french : en) || '';
        return ((data && data.categories) || []).map((group) => ({
            id: group.id,
            label: pick(group.label, group.label_fr),
            members: (group.members || []).filter((m) => m && m.name).map((m) => ({
                id: m.id,
                name: m.name,
                title: pick(m.title, m.title_fr),
                bio: pick(m.bio, m.bio_fr),
                photoUrl: m.photo_url || '',
                initials: initials(m.name),
            })),
        }));
    }

    function safeImageUrl(value) {
        try {
            const url = new URL(String(value || ''));
            return url.protocol === 'https:' ? url.href : '';
        } catch (_) {
            return '';
        }
    }

    function start(win) {
        const doc = win.document;
        const API_BASE = String(win.MCC_TEAM_API_BASE || win.MCC_ENGAGEMENT_API_BASE || DEFAULT_API_BASE).replace(/\/$/, '');

        function language() {
            return doc.body && doc.body.dataset.lang === 'fr' ? 'fr' : 'en';
        }

        function el(tag, className, text) {
            const node = doc.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined && text !== null) node.textContent = text;
            return node;
        }

        function card(member, lang) {
            const article = el('article', 'leadership-card');
            const body = el('div', 'leadership-card-body');

            const avatar = el('div', 'leadership-avatar');
            const src = safeImageUrl(member.photoUrl);
            if (src) {
                const img = el('img');
                img.src = src;
                img.alt = member.name;
                img.loading = 'lazy';
                img.decoding = 'async';
                // A photo that fails to load falls back to the initials.
                img.addEventListener('error', () => {
                    avatar.replaceChildren(el('span', 'leadership-initials', member.initials));
                    avatar.setAttribute('aria-hidden', 'true');
                });
                avatar.appendChild(img);
            } else {
                avatar.setAttribute('aria-hidden', 'true');
                avatar.appendChild(el('span', 'leadership-initials', member.initials));
            }
            body.appendChild(avatar);

            body.appendChild(el('h4', 'leadership-name', member.name));
            body.appendChild(el('p', 'leadership-role', member.title));

            const parts = paragraphs(member.bio);
            if (parts.length) {
                const bio = el('div', 'leadership-bio');
                parts.forEach((text) => bio.appendChild(el('p', '', text)));
                body.appendChild(bio);
                if (member.bio.length > FOLD_AFTER_CHARS) {
                    const words = COPY[lang] || COPY.en;
                    bio.classList.add('is-folded');
                    bio.id = `team-bio-${member.id}`;
                    const toggle = el('button', 'leadership-bio-toggle', words.more);
                    toggle.type = 'button';
                    toggle.setAttribute('aria-expanded', 'false');
                    toggle.setAttribute('aria-controls', bio.id);
                    toggle.addEventListener('click', () => {
                        const open = bio.classList.toggle('is-folded') === false;
                        toggle.setAttribute('aria-expanded', String(open));
                        toggle.textContent = open ? words.less : words.more;
                    });
                    body.appendChild(toggle);
                }
            }
            article.appendChild(body);
            return article;
        }

        function groupBlock(group, lang) {
            const block = el('div', 'team-group');
            block.dataset.teamGroup = group.id;
            block.appendChild(el('h3', 'team-group-title', group.label));
            const grid = el('div', 'leadership-grid');
            group.members.forEach((m) => grid.appendChild(card(m, lang)));
            block.appendChild(grid);
            return block;
        }

        function render(section, data) {
            const container = section.querySelector('[data-team-groups]');
            if (!container) return;
            const lang = language();
            const groups = groupsFor(data, lang).filter((group) => group.members.length);
            container.replaceChildren(...groups.map((group) => groupBlock(group, lang)));
            // Staff hid everyone: leave the whole section off rather than show an empty heading.
            section.hidden = groups.length === 0;
        }

        async function load() {
            const controller = typeof win.AbortController === 'function' ? new win.AbortController() : null;
            const timer = controller ? win.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
            try {
                const response = await win.fetch(`${API_BASE}/public/website-team`, {
                    headers: { Accept: 'application/json' },
                    signal: controller ? controller.signal : undefined,
                });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return await response.json();
            } finally {
                if (timer) win.clearTimeout(timer);
            }
        }

        async function init() {
            const section = doc.querySelector('[data-team-section]');
            if (!section) return;
            let data;
            try {
                data = await load();
            } catch (_) {
                return; // Keep the team the HTML was published with.
            }
            if (!data || !Array.isArray(data.categories)) return;
            render(section, data);
            if (typeof win.MutationObserver === 'function' && doc.body) {
                new win.MutationObserver(() => render(section, data))
                    .observe(doc.body, { attributes: true, attributeFilter: ['data-lang'] });
            }
        }

        // Arriving from the "The MCC Team" menu link: the browser jumps to the
        // section early, then images above it finish loading and push it down.
        // Settle on it once the page has loaded, unless the visitor has moved on.
        function settleOnTeam() {
            if (win.location.hash !== '#leadership') return;
            const section = doc.getElementById('leadership');
            if (!section || section.hidden) return;
            const offset = parseFloat(win.getComputedStyle(section).scrollMarginTop) || 0;
            const drift = section.getBoundingClientRect().top - offset;
            if (Math.abs(drift) > 2 && Math.abs(drift) < win.innerHeight) section.scrollIntoView({ block: 'start' });
        }
        if (doc.readyState === 'complete') settleOnTeam();
        else win.addEventListener('load', settleOnTeam, { once: true });

        if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
        else init();
    }

    return { initials, paragraphs, groupsFor, safeImageUrl, start, FOLD_AFTER_CHARS };
});
