// services/auth_service.go — authentication service
package services

import (
	"fmt"
)

// VerifyStudentIdentity validates a student's credentials via WebVPN
// and the academic affairs system, returning real name, grade, and major.
func VerifyStudentIdentity(studentID, webvpnPassword, teachPassword string) (realName, grade, major string, err error) {
	vpn := NewWebVPNLogin()
	success, session, msg := vpn.Login(studentID, webvpnPassword)
	if !success {
		return "", "", "", fmt.Errorf("WebVPN 验证失败: %s", msg)
	}
	realName, grade, major = ExtractStudentInfo(session, studentID, teachPassword)
	if realName == "" {
		return "", "", "", fmt.Errorf("无法从教务系统获取学生信息，请检查教务密码是否正确")
	}
	return realName, grade, major, nil
}
