// Offline Docker edition. Each port has its own web root and browser storage.
package main

import (
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"strings"
	"time"
)

func site(port, root string) {
	h := http.NewServeMux()
	h.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		if strings.HasSuffix(r.URL.Path, "/") {
			name += "index.html"
		}
		if !fs.ValidPath(name) {
			http.NotFound(w, r)
			return
		}
		f, err := os.Open(root + "/" + name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		info, err := f.Stat()
		if err != nil || !info.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeContent(w, r, name, info.ModTime(), f)
	})
	s := http.Server{Addr: ":" + port, Handler: h, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second}
	log.Fatal(s.ListenAndServe())
}

func main() {
	for ext, typ := range map[string]string{".woff2": "font/woff2", ".woff": "font/woff", ".js": "text/javascript", ".svg": "image/svg+xml"} {
		if err := mime.AddExtensionType(ext, typ); err != nil {
			log.Fatal(err)
		}
	}
	go site("5308", "/sites/talk")
	site("18080", "/sites/home")
}
