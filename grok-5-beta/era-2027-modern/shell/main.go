// Native window host for Tank Wars Evolution. It serves the bundled game files
// from Contents/Resources/game over a private app:// scheme (no sockets) and
// stores settings in the user's application data folder.
package main

import (
	"encoding/json"
	"errors"
	"log"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	"github.com/crgimenes/glaze"
	"github.com/crgimenes/glaze/menu"
)

const appName = "Tank Wars Evolution (2027)"

var mimeTypes = map[string]string{
	".html": "text/html",
	".js":   "text/javascript",
	".css":  "text/css",
	".png":  "image/png",
}

func init() { runtime.LockOSThread() }

func gameDir() string {
	if d := os.Getenv("TW_GAME_DIR"); d != "" {
		return d
	}
	exe, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	if r, err := filepath.EvalSymlinks(exe); err == nil {
		exe = r
	}
	return filepath.Join(filepath.Dir(exe), "..", "Resources", "game")
}

func dataFile() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		dir = os.TempDir()
	}
	return filepath.Join(dir, "TankWarsEvolution2027", "settings.json")
}

type store struct {
	mu   sync.Mutex
	path string
}

func (s *store) load() string {
	b, err := os.ReadFile(s.path)
	if err != nil || !json.Valid(b) {
		return ""
	}
	return string(b)
}

func (s *store) save(data string) error {
	if len(data) > 1<<20 || !json.Valid([]byte(data)) {
		return errors.New("invalid settings")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, []byte(data), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func handler(root string) glaze.SchemeHandler {
	return func(req *glaze.SchemeRequest) *glaze.SchemeResponse {
		u, err := url.Parse(req.URL)
		if err != nil {
			return nil
		}
		name := strings.TrimPrefix(path.Clean("/"+u.Path), "/")
		if name == "" {
			name = "index.html"
		}
		body, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(name)))
		if err != nil {
			return nil
		}
		return &glaze.SchemeResponse{Body: body, MIMEType: mimeTypes[path.Ext(name)]}
	}
}

func main() {
	st := &store{path: dataFile()}
	w, err := glaze.NewWithOptions(glaze.Options{
		SchemeHandlers:    map[string]glaze.SchemeHandler{"app": handler(gameDir())},
		AcceptsFirstMouse: true,
		Ephemeral:         true,
	})
	if err != nil {
		log.Fatal(err)
	}
	defer w.Destroy()

	w.SetTitle(appName)
	w.SetSize(1280, 800, glaze.HintNone)
	w.SetSize(800, 560, glaze.HintMin)
	prepareWindow(w.Window())

	toggle := func() { toggleFullscreen(w.Window()) }
	boot, _ := json.Marshal(map[string]string{"data": st.load()})
	w.Init("window.__TW_NATIVE__ = " + string(boot) + ";")
	must(w.Bind("twSave", st.save))
	must(w.Bind("twFullscreen", func() { w.Dispatch(toggle) }))
	must(w.Bind("twPadStart", func() { startGamepadBridge(w) }))
	must(w.Bind("twQuit", func() { w.Terminate() }))

	_, err = menu.Set([]menu.Item{
		{Title: appName, Submenu: []menu.Item{
			{Title: "Hide " + appName, Shortcut: "cmd+h", Selector: "hide:"},
			{Separator: true},
			{Title: "Quit " + appName, Shortcut: "cmd+q", OnClick: w.Terminate},
		}},
		{Title: "Edit", Submenu: []menu.Item{
			{Title: "Cut", Shortcut: "cmd+x", Selector: "cut:"},
			{Title: "Copy", Shortcut: "cmd+c", Selector: "copy:"},
			{Title: "Paste", Shortcut: "cmd+v", Selector: "paste:"},
			{Title: "Select All", Shortcut: "cmd+a", Selector: "selectAll:"},
		}},
		{Title: "View", Submenu: []menu.Item{
			{Title: "Toggle Full Screen", Shortcut: "cmd+ctrl+f", OnClick: toggle},
			{Title: "Minimize", Shortcut: "cmd+m", Selector: "performMiniaturize:"},
		}},
	}, menu.Options{Window: w.Window()})
	if err != nil {
		log.Println("menu:", err)
	}

	w.Navigate("app://game/index.html")
	w.Run()
}

func must(err error) {
	if err != nil {
		log.Fatal(err)
	}
}
