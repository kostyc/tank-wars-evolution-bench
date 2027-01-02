package main

import (
	"unsafe"

	"github.com/ebitengine/purego/objc"
)

const fullScreenPrimary = 1 << 7 // NSWindowCollectionBehaviorFullScreenPrimary

func nsWindow(p unsafe.Pointer) objc.ID { return objc.ID(uintptr(p)) }

func prepareWindow(p unsafe.Pointer) {
	win := nsWindow(p)
	win.Send(objc.RegisterName("setCollectionBehavior:"), uint(fullScreenPrimary))
	black := objc.ID(objc.GetClass("NSColor")).Send(objc.RegisterName("blackColor"))
	win.Send(objc.RegisterName("setBackgroundColor:"), black)
}

func toggleFullscreen(p unsafe.Pointer) {
	nsWindow(p).Send(objc.RegisterName("toggleFullScreen:"), objc.ID(0))
}
