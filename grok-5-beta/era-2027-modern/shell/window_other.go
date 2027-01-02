//go:build !darwin

package main

import (
	"unsafe"

	"github.com/crgimenes/glaze"
)

func prepareWindow(unsafe.Pointer)     {}
func toggleFullscreen(unsafe.Pointer)  {}
func startGamepadBridge(glaze.WebView) {}
