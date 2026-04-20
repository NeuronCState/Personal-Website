package teach

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

func handleTeachEvaluation(w http.ResponseWriter, r *http.Request) {
	jsonError(w, 400, "教学质量评价功能暂未开放")
}

// ══════════════════════════════════════════
// 选课（暂未开放）
// ══════════════════════════════════════════



