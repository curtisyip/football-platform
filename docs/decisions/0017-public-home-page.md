# 0017: A professional public home page

Status: accepted. Date: 23 December 2026.

## Context

The owner asked for the public site to look like one built by a professional, comparable to the target events' own websites: a hero with a photo or video, sections in one, two or four columns, and a full footer. The public site must still load in under 2 seconds on a slow phone connection (N1), work without JavaScript (N2) and stay served from the CDN when the app is down (N3). CLAUDE.md asks before adding infrastructure or anything that may cost money.

The owner chose (23 December 2026):

- a photo hero with a **video on wide screens only**;
- **organiser-editable** About text, key dates and an organiser contact;
- the photo and video as **links the organiser pastes** to files they host, so there is no upload screen and no new storage.

## Decision

1. **Six optional tournament fields:** hero photo link, hero video link, About (up to 2,000 characters), key dates (up to 1,000, one per line), contact name and contact email.
   - Links must start with `https://`, with no spaces, quotes or angle brackets. The API and a database check both enforce this.
   - Saved through `PUT /api/tournaments/:t/public-info` and audited as `tournament.public-info` with before and after.
   - Edited in the organiser app's "Public site" section. Blank fields clear.
2. **Every public page** gets a site header (the tournament name, a link to each age group and to Matches) and a full footer: the tournament and its dates and venues, age-group links, Explore links, the contact when set, and "Last updated" with Refresh. Other pages keep their single column with breadcrumbs.
3. **The home page:**
   - a hero with the dates, the name, a one-line summary, "Find your team" and "All matches and results";
   - the tournament in four figures;
   - About and key dates in two columns (in "16 Jan: Pool matches" the date is in bold);
   - age groups in four columns, each with "Find a team";
   - latest results and coming up in two columns;
   - venues with a map link;
   - a contact band.

   Sections with nothing to show are left out. Without a photo the hero is the drawn pitch banner.
4. **The video plays on wide screens only.** Its `<source>` has `media="(min-width: 64rem) and (prefers-reduced-motion: no-preference)"`, so phones and people who turn off motion never download it, and CSS hides the element there too. It is muted, loops, plays inline, has the photo as its poster, and is hidden from screen readers. The photo is an `<img>` with no alt text (it is decorative) and `referrerpolicy="no-referrer"`.
5. **Page weight:** the hero, figures and section styles are sent only with the home page. Other pages keep their budgets: the team page under 20 KB and the spike page under 14 KB, uncompressed. The organiser form asks for a photo under about 200 KB.
6. **Rights and privacy:** the organiser hosts only photos and videos they have the rights to. The contact is an adult, ideally a shared tournament address, and is shown publicly. No players' or children's data.
7. **Not built:** uploads and file storage, sponsor logos, and a video on phones. They would need storage, and the video on phones would break N1. Ask before adding any of them.
