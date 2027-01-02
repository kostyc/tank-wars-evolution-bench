package main

import (
	"fmt"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/crgimenes/glaze"
	"github.com/ebitengine/purego"
	"github.com/ebitengine/purego/objc"
)

// Fallback controller bridge. It starts only when the web view does not expose
// navigator.getGamepads, and feeds the same standard-mapping layout.

var padOnce sync.Once
var sels = map[string]objc.SEL{}

func sel(n string) objc.SEL {
	s, ok := sels[n]
	if !ok {
		s = objc.RegisterName(n)
		sels[n] = s
	}
	return s
}

func get(o objc.ID, n string) objc.ID {
	if o == 0 || !objc.Send[bool](o, sel("respondsToSelector:"), sel(n)) {
		return 0
	}
	return o.Send(sel(n))
}

func value(o objc.ID) float32 {
	if o == 0 {
		return 0
	}
	return objc.Send[float32](o, sel("value"))
}

func readPad() string {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	pool := objc.ID(objc.GetClass("NSAutoreleasePool")).Send(sel("alloc")).Send(sel("init"))
	defer pool.Send(sel("drain"))

	list := get(objc.ID(objc.GetClass("GCController")), "controllers")
	if list == 0 {
		return "null"
	}
	n := int(list.Send(sel("count")))
	for i := 0; i < n; i++ {
		g := get(list.Send(sel("objectAtIndex:"), uint(i)), "extendedGamepad")
		if g == 0 {
			continue
		}
		dpad, l, r := get(g, "dpad"), get(g, "leftThumbstick"), get(g, "rightThumbstick")
		btns := []objc.ID{
			get(g, "buttonA"), get(g, "buttonB"), get(g, "buttonX"), get(g, "buttonY"),
			get(g, "leftShoulder"), get(g, "rightShoulder"), get(g, "leftTrigger"), get(g, "rightTrigger"),
			get(g, "buttonOptions"), get(g, "buttonMenu"), get(g, "leftThumbstickButton"), get(g, "rightThumbstickButton"),
			get(dpad, "up"), get(dpad, "down"), get(dpad, "left"), get(dpad, "right"),
		}
		out := make([]string, 0, 20)
		out = append(out, fmt.Sprintf("%.2f,%.2f,%.2f,%.2f",
			value(get(l, "xAxis")), -value(get(l, "yAxis")), value(get(r, "xAxis")), -value(get(r, "yAxis"))))
		for _, b := range btns {
			out = append(out, fmt.Sprintf("%.2f", value(b)))
		}
		return "[" + strings.Join(out, ",") + "]"
	}
	return "null"
}

func startGamepadBridge(w glaze.WebView) {
	padOnce.Do(func() {
		if _, err := purego.Dlopen("/System/Library/Frameworks/GameController.framework/GameController", purego.RTLD_GLOBAL|purego.RTLD_LAZY); err != nil {
			return
		}
		go func() {
			last := "null"
			for {
				ch := make(chan string, 1)
				w.Dispatch(func() {
					s := readPad()
					if s != last {
						last = s
						w.Eval("window.__twPad && window.__twPad(" + s + ")")
					}
					ch <- s
				})
				if <-ch == "null" {
					time.Sleep(500 * time.Millisecond)
				} else {
					time.Sleep(16 * time.Millisecond)
				}
			}
		}()
	})
}
