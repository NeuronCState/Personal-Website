// tools/crypto.go — re-exports from internal/service (backward compatibility)
package tools

import (
	"personal-website/internal/service"
)

var Encrypt = service.Encrypt
var Decrypt = service.Decrypt
var IsEncrypted = service.IsEncrypted
