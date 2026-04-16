package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/shirou/gopsutil/v3/cpu"
	"github.com/shirou/gopsutil/v3/disk"
	"github.com/shirou/gopsutil/v3/host"
	"github.com/shirou/gopsutil/v3/mem"
	"github.com/shirou/gopsutil/v3/net"
)

// ══════════════════════════════════════════
// 系统监控
// ══════════════════════════════════════════

type SystemStats struct {
	mu   sync.RWMutex
	data map[string]interface{}
}

var sysStats = &SystemStats{
	data: map[string]interface{}{},
}

// collectStats 后台采集系统数据
func collectStats() {
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()

	var prevNetIO []net.IOCountersStat
	prevTime := time.Now()

	// 静态系统信息（只采集一次）
	physCores, _ := cpu.Counts(false)
	logCores, _ := cpu.Counts(true)

	cpuInfos, _ := cpu.Info()
	chipName := "Unknown"
	if len(cpuInfos) > 0 {
		chipName = cpuInfos[0].ModelName
	}

	osInfo := runtime.GOOS
	hostInfo, _ := host.Info()
	hostName := "Unknown"
	if hostInfo != nil {
		osInfo = hostInfo.Platform + " " + hostInfo.PlatformVersion
		hostName = hostInfo.Hostname
	}
	// 如果 host.Info 没拿到 hostname，用 os.Hostname
	if hostName == "" || hostName == "Unknown" {
		if h, err := os.Hostname(); err == nil && h != "" {
			hostName = h
		}
	}

	// 采集闭包 — 首次立即执行一次，消除 2s 延迟
	collectOnce := func() {
		stats := map[string]interface{}{}

		// 系统信息
		stats["sys_os"] = osInfo
		stats["sys_chip"] = chipName
		stats["sys_model"] = hostName
		stats["sys_memory"] = ""
		stats["cpu_count_physical"] = physCores
		stats["cpu_count_logical"] = logCores

		// 运行时间
		uptime, err := host.Uptime()
		if err == nil {
			stats["uptime_text"] = fmtUptime(uptime)
		}

		// CPU
		cpuPcts, err := cpu.Percent(0, false)
		if err == nil && len(cpuPcts) > 0 {
			stats["cpu_pct"] = math.Round(cpuPcts[0]*10) / 10
		}

		// Memory
		vm, err := mem.VirtualMemory()
		if err == nil {
			stats["mem_pct"] = math.Round(vm.UsedPercent*10) / 10
			stats["mem_used_fmt"] = fmtBytes(vm.Used)
			stats["mem_total_fmt"] = fmtBytes(vm.Total)
			stats["sys_memory"] = fmtBytes(vm.Total)
		}

		// Disk
		du, err := disk.Usage("/")
		if err != nil {
			du, err = disk.Usage("C:\\")
		}
		if err == nil {
			stats["disk_pct"] = math.Round(du.UsedPercent*10) / 10
			stats["disk_used_fmt"] = fmtBytes(du.Used)
			stats["disk_total_fmt"] = fmtBytes(du.Total)
		}

		// Network
		netIO, err := net.IOCounters(false)
		if err == nil && len(netIO) > 0 {
			now := time.Now()
			if prevNetIO != nil && len(prevNetIO) > 0 {
				dt := now.Sub(prevTime).Seconds()
				if dt > 0 {
					sentRate := float64(netIO[0].BytesSent-prevNetIO[0].BytesSent) / dt
					recvRate := float64(netIO[0].BytesRecv-prevNetIO[0].BytesRecv) / dt
					stats["net_up_speed"] = math.Round(sentRate)
					stats["net_down_speed"] = math.Round(recvRate)
					stats["net_up_speed_fmt"] = fmtSpeed(sentRate)
					stats["net_down_speed_fmt"] = fmtSpeed(recvRate)
				}
			}
			stats["net_sent_total_fmt"] = fmtBytes(netIO[0].BytesSent)
			stats["net_recv_total_fmt"] = fmtBytes(netIO[0].BytesRecv)
			prevNetIO = netIO
			prevTime = now
		}

		// GPU (尝试 nvidia-smi)
		gpuInfo := getGPUInfo()
		if gpuInfo != nil {
			stats["gpu_pct"] = gpuInfo["utilization"]
			stats["gpu_name"] = gpuInfo["name"]
			memUsedMB, _ := gpuInfo["memory_used"].(float64)
			memTotalMB, _ := gpuInfo["memory_total"].(float64)
			stats["gpu_mem_used_fmt"] = fmt.Sprintf("%.0f MB", memUsedMB)
			stats["gpu_mem_total_fmt"] = fmt.Sprintf("%.0f MB", memTotalMB)
			if temp, ok := gpuInfo["temperature"].(float64); ok {
				stats["cpu_temp"] = temp // GPU temp shown as reference
			}
		} else {
			stats["gpu_name"] = ""
		}

		// Power metrics via powermetrics (requires passwordless sudo on macOS)
		pw := getPowerMetrics()
		if pw != nil {
			stats["power_total"] = pw["total"]
			stats["power_cpu"] = pw["cpu"]
			stats["power_gpu"] = pw["gpu"]
			stats["power_ane"] = pw["ane"]
		} else {
			stats["power_total"] = nil // 信号前端显示"需 sudo 权限"
		}

		// SOC Temperature via powermetrics thermal sampler
		temp := getTemperature()
		if temp != nil {
			stats["soc_temp"] = temp["celsius"]
			stats["soc_temp_level"] = temp["level"]
		}

		// 时间
		stats["timestamp"] = time.Now().Format(time.RFC3339)

		sysStats.mu.Lock()
		sysStats.data = stats
		sysStats.mu.Unlock()
	}

	// 首次立即采集，之后每 2s 一次
	collectOnce()
	for range ticker.C {
		collectOnce()
	}
}

func getGPUInfo() map[string]interface{} {
	cmd := exec.Command("nvidia-smi",
		"--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
		"--format=csv,noheader,nounits")
	out, err := cmd.Output()
	if err != nil {
		return nil
	}
	line := strings.TrimSpace(string(out))
	if line == "" {
		return nil
	}
	parts := strings.Split(line, ", ")
	if len(parts) < 5 {
		return nil
	}
	util, _ := strconv.ParseFloat(strings.TrimSpace(parts[1]), 64)
	memUsed, _ := strconv.ParseFloat(strings.TrimSpace(parts[2]), 64)
	memTotal, _ := strconv.ParseFloat(strings.TrimSpace(parts[3]), 64)
	temp, _ := strconv.ParseFloat(strings.TrimSpace(parts[4]), 64)
	return map[string]interface{}{
		"name":         strings.TrimSpace(parts[0]),
		"utilization":  util,
		"memory_used":  memUsed,
		"memory_total": memTotal,
		"temperature":  temp,
	}
}

// canSudo 检查是否可以用 passwordless sudo
func canSudo() bool {
	cmd := exec.Command("sudo", "-n", "true")
	err := cmd.Run()
	return err == nil
}

// powermetrics 缓存（避免频繁调用）
var (
	pwCache     map[string]interface{}
	pwCacheTime time.Time
	pwCacheTTL  = 5 * time.Second
)

// getPowerMetrics 通过 sudo powermetrics 获取功耗数据（mW）
// 返回 nil 表示没有 sudo 权限
func getPowerMetrics() map[string]interface{} {
	if runtime.GOOS != "darwin" {
		return nil
	}
	// 缓存检查
	if pwCache != nil && time.Since(pwCacheTime) < pwCacheTTL {
		return pwCache
	}
	if !canSudo() {
		return nil
	}
	// sudo powermetrics -i 1000 -n 1: 采样 1 秒
	cmd := exec.Command("sudo", "powermetrics", "-i", "1000", "-n", "1")
	out, err := cmd.Output()
	if err != nil {
		return nil
	}
	lines := strings.Split(string(out), "\n")
	var cpuPW, gpuPW, anePW, combinedPW float64
	cpuRe := regexp.MustCompile(`(?i)cpu power:\s*(\d+)\s*mW`)
	gpuRe := regexp.MustCompile(`(?i)gpu power:\s*(\d+)\s*mW`)
	aneRe := regexp.MustCompile(`(?i)ane power:\s*(\d+)\s*mW`)
	combinedRe := regexp.MustCompile(`(?i)combined power.*:\s*(\d+)\s*mW`)
	for _, line := range lines {
		if m := cpuRe.FindStringSubmatch(line); len(m) == 2 {
			if v, err := strconv.ParseFloat(m[1], 64); err == nil {
				cpuPW = v
			}
		}
		if m := gpuRe.FindStringSubmatch(line); len(m) == 2 {
			if v, err := strconv.ParseFloat(m[1], 64); err == nil {
				gpuPW = v
			}
		}
		if m := aneRe.FindStringSubmatch(line); len(m) == 2 {
			if v, err := strconv.ParseFloat(m[1], 64); err == nil {
				anePW = v
			}
		}
		if m := combinedRe.FindStringSubmatch(line); len(m) == 2 {
			if v, err := strconv.ParseFloat(m[1], 64); err == nil {
				combinedPW = v
			}
		}
	}
	// mW → W
	// 优先使用 Combined Power（CPU+GPU+ANE 总和），fallback 到各自求和
	totalPW := combinedPW
	if totalPW == 0 {
		totalPW = cpuPW + gpuPW + anePW
	}
	result := map[string]interface{}{
		"total": math.Round(totalPW/10) / 100,
		"cpu":   math.Round(cpuPW/10) / 100,
		"gpu":   math.Round(gpuPW/10) / 100,
		"ane":   math.Round(anePW/10) / 100,
	}
	pwCache = result
	pwCacheTime = time.Now()
	return result
}

// ── SOC 温度读取 ──

// getTemperature 通过 sudo powermetrics --samplers thermal 获取 SOC 温度
// M4 Mac 上只有热压力等级，转换为近似的 °C 值
func getTemperature() map[string]interface{} {
	// 尝试使用系统自带的 powermetrics（SMC 被保护，istats 也需要 root）
	// 由于 Go 服务器以 sudo 运行，子进程 sudo 调用会成功
	cmd := exec.Command("sudo", "powermetrics", "-i", "500", "-n", "1", "--samplers", "thermal")
	out, err := cmd.Output()
	if err != nil {
		return nil
	}

	// 解析热压力等级
	levelRe := regexp.MustCompile(`(?i)Current pressure level:\s*(\w+)`)
	m := levelRe.FindStringSubmatch(string(out))
	if len(m) != 2 {
		return nil
	}
	level := strings.TrimSpace(m[1])

	// M4 Mac 熱壓力等級 -> 估計溫度範圍
	// 這些值是基於 Apple Silicon M 系列晶片的常見行爲經驗值
	var celsius float64
	switch level {
	case "Nominal":
		celsius = 45 // 正常待機/輕負載
	case "Fair":
		celsius = 58 // 中等負載
	case "Serious":
		celsius = 72 // 持續高負載
	case "Critical":
		celsius = 85 // 溫度過高，降頻風險
	default:
		celsius = 0
	}

	return map[string]interface{}{
		"celsius": celsius,
		"level":    level,
	}
}

// ── 格式化工具 ──

func fmtBytes(b uint64) string {
	const (
		KB = 1024
		MB = KB * 1024
		GB = MB * 1024
		TB = GB * 1024
	)
	switch {
	case b >= TB:
		return fmt.Sprintf("%.1f TB", float64(b)/float64(TB))
	case b >= GB:
		return fmt.Sprintf("%.1f GB", float64(b)/float64(GB))
	case b >= MB:
		return fmt.Sprintf("%.1f MB", float64(b)/float64(MB))
	case b >= KB:
		return fmt.Sprintf("%.1f KB", float64(b)/float64(KB))
	default:
		return fmt.Sprintf("%d B", b)
	}
}

func fmtSpeed(bps float64) string {
	if bps < 0 {
		bps = 0
	}
	return fmtBytes(uint64(bps)) + "/s"
}

func fmtUptime(sec uint64) string {
	days := sec / 86400
	hours := (sec % 86400) / 3600
	minutes := (sec % 3600) / 60
	if days > 0 {
		return fmt.Sprintf("%d天%d小时%d分钟", days, hours, minutes)
	}
	if hours > 0 {
		return fmt.Sprintf("%d小时%d分钟", hours, minutes)
	}
	return fmt.Sprintf("%d分钟", minutes)
}

// handleSystemStats 返回系统状态
func handleSystemStats(w http.ResponseWriter, r *http.Request) {
	sysStats.mu.RLock()
	data := sysStats.data
	sysStats.mu.RUnlock()

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(data)
}

var _ = log.Println
var _ = strconv.Itoa
