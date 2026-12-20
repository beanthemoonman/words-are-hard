// Package static embeds the built frontend. `make build` copies web/dist here.
package static

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var files embed.FS

// Dist is the built SPA, or just .gitkeep if the frontend has not been built.
func Dist() fs.FS {
	dist, err := fs.Sub(files, "dist")
	if err != nil {
		panic(err) // only possible if the constant path above is invalid
	}
	return dist
}
