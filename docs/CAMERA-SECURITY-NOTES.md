# Camera and identity security notes

- The national ID image must be captured live through `getUserMedia`; do not provide a gallery/file-upload path for the national ID.
- Personal portrait may be captured live or selected from the device gallery.
- Camera access requires HTTPS (or localhost) and explicit browser permission.
- The browser sends a JPEG capture to the backend; the backend must enforce size, image decoding, and format checks.
- OCR plus roster matching is not proof of card authenticity or liveness. Manual administrative review remains mandatory.
- Production deployment must use TLS, secure cookies, rate limiting at a trusted proxy, private persistent storage, audit logs, PostgreSQL, encrypted backups, and approved data residency.
