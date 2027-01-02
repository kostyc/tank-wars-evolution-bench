// Minimal Cocoa + WKWebView host for Tank Wars Evolution.
// Written against the Objective-C runtime in plain C so it can be
// cross-compiled for arm64 macOS without the Apple SDK headers.

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdbool.h>
#include <dlfcn.h>
#include <sys/stat.h>

typedef void *id;
typedef void *SEL;
typedef struct { double x, y, w, h; } Rect;

extern id objc_getClass(const char *);
extern SEL sel_registerName(const char *);
extern void objc_msgSend(void);
extern id objc_allocateClassPair(id, const char *, unsigned long);
extern void objc_registerClassPair(id);
extern bool class_addMethod(id, SEL, void *, const char *);
extern id objc_getProtocol(const char *);
extern bool class_addProtocol(id, id);
extern void *objc_autoreleasePoolPush(void);

#define S(n) sel_registerName(n)
#define K(n) objc_getClass(n)
// Typed message sends (arm64 requires exact prototypes).
#define M0(r, o, s) ((r(*)(id, SEL))objc_msgSend)((o), S(s))
#define M1(r, o, s, t1, a1) ((r(*)(id, SEL, t1))objc_msgSend)((o), S(s), (a1))
#define M2(r, o, s, t1, a1, t2, a2) ((r(*)(id, SEL, t1, t2))objc_msgSend)((o), S(s), (a1), (a2))
#define M3(r, o, s, t1, a1, t2, a2, t3, a3) ((r(*)(id, SEL, t1, t2, t3))objc_msgSend)((o), S(s), (a1), (a2), (a3))
#define M4(r, o, s, t1, a1, t2, a2, t3, a3, t4, a4) ((r(*)(id, SEL, t1, t2, t3, t4))objc_msgSend)((o), S(s), (a1), (a2), (a3), (a4))

static id app, win, web;
static char savePath[2048];

static id str(const char *s) { return M1(id, K("NSString"), "stringWithUTF8String:", const char *, s); }
static const char *cstr(id s) { return s ? M0(const char *, s, "UTF8String") : ""; }
static id make(const char *cls) { return M0(id, M0(id, K(cls), "alloc"), "init"); }

static char *readFile(const char *path, size_t *len) {
  FILE *f = fopen(path, "rb");
  if (!f) { *len = 0; return NULL; }
  fseek(f, 0, SEEK_END);
  long n = ftell(f);
  fseek(f, 0, SEEK_SET);
  char *b = malloc(n + 1);
  *len = fread(b, 1, n, f);
  b[*len] = 0;
  fclose(f);
  return b;
}

static void writeSave(const char *json) {
  char tmp[2100];
  snprintf(tmp, sizeof tmp, "%s.tmp", savePath);
  FILE *f = fopen(tmp, "wb");
  if (!f) return;
  fputs(json, f);
  fclose(f);
  rename(tmp, savePath);
}

// window.webkit.messageHandlers.twe.postMessage(...)
static void onMessage(id self, SEL cmd, id ctl, id msg) {
  (void)self; (void)cmd; (void)ctl;
  const char *body = cstr(M0(id, msg, "body"));
  if (!strncmp(body, "save:", 5)) writeSave(body + 5);
  else if (!strcmp(body, "fullscreen")) M1(void, win, "toggleFullScreen:", id, NULL);
  else if (!strcmp(body, "quit")) M1(void, app, "terminate:", id, NULL);
}

static bool shouldTerminate(id self, SEL cmd, id sender) { (void)self; (void)cmd; (void)sender; return true; }

static id menuItem(id menu, const char *title, const char *action, const char *key) {
  return M3(id, menu, "addItemWithTitle:action:keyEquivalent:", id, str(title), SEL, action ? S(action) : NULL, id, str(key));
}

static id submenu(id bar, const char *title) {
  id item = make("NSMenuItem");
  M1(void, bar, "addItem:", id, item);
  id m = M1(id, M0(id, K("NSMenu"), "alloc"), "initWithTitle:", id, str(title));
  M1(void, item, "setSubmenu:", id, m);
  return m;
}

// Build a JS string literal holding the saved settings.
static char *bootScript(const char *save, size_t n) {
  char *out = malloc(n * 6 + 64), *o = out;
  o += sprintf(o, "window.__TWE_SAVE__=\"");
  for (size_t i = 0; i < n; i++) {
    unsigned char c = save[i];
    if (c == '"' || c == '\\') { *o++ = '\\'; *o++ = c; }
    else if (c < 0x20 || c == '<') o += sprintf(o, "\\u%04x", c);
    else *o++ = c;
  }
  strcpy(o, "\";");
  return out;
}

int main(void) {
  objc_autoreleasePoolPush();
  dlopen("/System/Library/Frameworks/Cocoa.framework/Cocoa", RTLD_NOW | RTLD_GLOBAL);
  dlopen("/System/Library/Frameworks/WebKit.framework/WebKit", RTLD_NOW | RTLD_GLOBAL);

  const char *home = getenv("HOME");
  char dir[2000];
  snprintf(dir, sizeof dir, "%s/Library/Application Support", home ? home : "/tmp");
  mkdir(dir, 0755);
  strcat(dir, "/Tank Wars Evolution 1990s");
  mkdir(dir, 0755);
  snprintf(savePath, sizeof savePath, "%s/settings.json", dir);

  id delCls = objc_allocateClassPair(K("NSObject"), "TWEDelegate", 0);
  class_addMethod(delCls, S("userContentController:didReceiveScriptMessage:"), (void *)onMessage, "v@:@@");
  class_addMethod(delCls, S("applicationShouldTerminateAfterLastWindowClosed:"), (void *)shouldTerminate, "B@:@");
  id proto = objc_getProtocol("WKScriptMessageHandler");
  if (proto) class_addProtocol(delCls, proto);
  objc_registerClassPair(delCls);
  id delegate = make("TWEDelegate");

  app = M0(id, K("NSApplication"), "sharedApplication");
  M1(bool, app, "setActivationPolicy:", long, 0);
  M1(void, app, "setDelegate:", id, delegate);

  id bar = make("NSMenu");
  id appMenu = submenu(bar, "Tank Wars Evolution");
  menuItem(appMenu, "About Tank Wars Evolution", "orderFrontStandardAboutPanel:", "");
  M1(void, appMenu, "addItem:", id, M0(id, K("NSMenuItem"), "separatorItem"));
  menuItem(appMenu, "Hide Tank Wars Evolution", "hide:", "h");
  menuItem(appMenu, "Quit Tank Wars Evolution", "terminate:", "q");
  id viewMenu = submenu(bar, "View");
  id fs = menuItem(viewMenu, "Toggle Full Screen", "toggleFullScreen:", "f");
  M1(void, fs, "setKeyEquivalentModifierMask:", unsigned long, (1UL << 18) | (1UL << 20)); // Ctrl+Cmd
  id winMenu = submenu(bar, "Window");
  menuItem(winMenu, "Minimize", "performMiniaturize:", "m");
  menuItem(winMenu, "Close", "performClose:", "w");
  M1(void, app, "setMainMenu:", id, bar);
  M1(void, app, "setWindowsMenu:", id, winMenu);

  Rect frame = {0, 0, 960, 720};
  // titled | closable | miniaturizable | resizable
  win = M4(id, M0(id, K("NSWindow"), "alloc"), "initWithContentRect:styleMask:backing:defer:", Rect, frame, unsigned long, 15, unsigned long, 2, bool, false);
  M1(void, win, "setReleasedWhenClosed:", bool, false);
  M1(void, win, "setTitle:", id, str("Tank Wars Evolution (1990s)"));
  M1(void, win, "setBackgroundColor:", id, M0(id, K("NSColor"), "blackColor"));
  M1(void, win, "setCollectionBehavior:", unsigned long, 1UL << 7); // fullScreenPrimary
  typedef struct { double w, h; } Size;
  Size minSize = {640, 480};
  M1(void, win, "setContentMinSize:", Size, minSize);

  id cfg = make("WKWebViewConfiguration");
  M1(void, cfg, "setMediaTypesRequiringUserActionForPlayback:", unsigned long, 0);
  id store = M0(id, K("WKWebsiteDataStore"), "nonPersistentDataStore");
  M1(void, cfg, "setWebsiteDataStore:", id, store);
  id ucc = M0(id, cfg, "userContentController");
  M2(void, ucc, "addScriptMessageHandler:name:", id, delegate, id, str("twe"));
  size_t n;
  char *save = readFile(savePath, &n);
  char *boot = bootScript(save ? save : "", n);
  id script = M3(id, M0(id, K("WKUserScript"), "alloc"), "initWithSource:injectionTime:forMainFrameOnly:", id, str(boot), long, 0, bool, true);
  M1(void, ucc, "addUserScript:", id, script);

  web = M2(id, M0(id, K("WKWebView"), "alloc"), "initWithFrame:configuration:", Rect, frame, id, cfg);
  M1(void, web, "setAutoresizingMask:", unsigned long, 2 | 16);
  M1(void, win, "setContentView:", id, web);

  id bundle = M0(id, K("NSBundle"), "mainBundle");
  char path[4096];
  snprintf(path, sizeof path, "%s/index.html", cstr(M0(id, bundle, "resourcePath")));
  char *html = readFile(path, &n);
  if (!html) { fprintf(stderr, "missing %s\n", path); return 1; }
  M2(id, web, "loadHTMLString:baseURL:", id, str(html), id, NULL);

  M0(void, win, "center");
  M1(void, win, "makeKeyAndOrderFront:", id, NULL);
  M1(bool, win, "makeFirstResponder:", id, web);
  M1(void, app, "activateIgnoringOtherApps:", bool, true);
  M0(void, app, "run");
  return 0;
}
