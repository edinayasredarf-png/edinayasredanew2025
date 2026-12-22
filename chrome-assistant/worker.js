// Handle the toolbar gesture explicitly so Chromium grants activeTab on the call tab.
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false});
chrome.action.onClicked.addListener(tab=>{
  chrome.sidePanel.open({windowId:tab.windowId}).catch(()=>{
    chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true});
  });
});
