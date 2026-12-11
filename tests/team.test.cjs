const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const team = require('../team.js');

const sample = {
    categories: [
        {
            id: 'admin', label: 'Administration', label_fr: 'Administration',
            members: [{
                id: 'm1', name: 'Harman Li', title: 'College Director', title_fr: 'Directeur du collège',
                bio: 'First paragraph.\n\nSecond   paragraph.', bio_fr: '', photo_url: '',
            }],
        },
        { id: 'academic', label: 'Academic', label_fr: 'Académique', members: [] },
    ],
};

test('initials use the first and last name', () => {
    assert.equal(team.initials('Ana Lana Guerini'), 'AG');
    assert.equal(team.initials('  harman  '), 'H');
    assert.equal(team.initials(''), '');
});

test('French is used where given and English otherwise', () => {
    const [admin, academic] = team.groupsFor(sample, 'fr');
    assert.equal(academic.label, 'Académique');
    assert.equal(admin.members[0].title, 'Directeur du collège');
    assert.equal(admin.members[0].bio, 'First paragraph.\n\nSecond   paragraph.');
    assert.equal(team.groupsFor(sample, 'en')[0].members[0].title, 'College Director');
});

test('bios split into paragraphs on blank lines', () => {
    assert.deepEqual(team.paragraphs('First paragraph.\n\nSecond   paragraph.\n\n\n'), ['First paragraph.', 'Second paragraph.']);
    assert.deepEqual(team.paragraphs(''), []);
});

test('only https photo links are used', () => {
    assert.equal(team.safeImageUrl('https://lms-system-backend-lake.vercel.app/api/public/website-team/m1/photo?v=1'),
        'https://lms-system-backend-lake.vercel.app/api/public/website-team/m1/photo?v=1');
    assert.equal(team.safeImageUrl('javascript:alert(1)'), '');
    assert.equal(team.safeImageUrl('http://example.com/a.jpg'), '');
});

test('the About page has a fallback card for both groups and loads team.js', () => {
    const html = fs.readFileSync(path.join(__dirname, '../about.html'), 'utf8');
    assert.match(html, /data-team-section/);
    assert.match(html, /data-team-groups/);
    for (const group of ['admin', 'academic']) {
        const block = html.split(`data-team-group="${group}"`)[1].split('data-team-group=')[0];
        assert.ok((block.match(/class="leadership-card"/g) || []).length >= 1, group);
    }
    assert.match(html, /<script src="team\.js"><\/script>/);
    assert.doesNotMatch(html, /Meet Our Leadership Team/);
});
