// Server has already authenticated this page. UI checks are not a security boundary.
window.isPasswordProtected=()=>true;
window.isPasswordVerified=()=>Boolean(window.__SELFHOST__);
window.isAdminVerified=()=>window.__SELFHOST__?.role==='admin';
window.showPasswordModal=()=>location.assign('/login');
window.showAdminPasswordModal=()=>{if(typeof showToast==='function')showToast('此功能僅供管理員使用','warning');};
window.handlePasswordSubmit=()=>location.assign('/login');
