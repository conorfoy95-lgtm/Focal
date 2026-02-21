const DEFAULT_BLOCKLIST = [
  "mail.google.com","docs.google.com","sheets.google.com","slides.google.com","drive.google.com",
  "calendar.google.com","outlook.live.com","outlook.office.com","outlook.office365.com","gmail.com",
  "notion.so","linear.app","jira.atlassian.com","confluence.atlassian.com","github.com","gitlab.com",
  "bitbucket.org","vercel.com","netlify.app","app.slack.com","teams.microsoft.com","zoom.us","whereby.com",
  "figma.com","airtable.com","monday.com","asana.com","trello.com","clickup.com","paypal.com","stripe.com",
  "revolut.com","wise.com","amazon.com","localhost"
];

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install") return;

  const existing = await chrome.storage.sync.get(["enabled", "density", "blocklist"]);
  const updates = {};

  if (typeof existing.enabled !== "boolean") updates.enabled = true;
  if (!Number.isInteger(existing.density)) updates.density = 3;
  if (!Array.isArray(existing.blocklist)) updates.blocklist = DEFAULT_BLOCKLIST;

  if (Object.keys(updates).length > 0) {
    await chrome.storage.sync.set(updates);
  }
});
