chrome.runtime.onInstalled.addListener(() => {
  // Replace the automatic toggle used by earlier versions.
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(console.error);
});

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) return;
  // The toolbar action grants activeTab before it opens the panel.
  void chrome.sidePanel.open({ tabId: tab.id }).catch(console.error);
});
