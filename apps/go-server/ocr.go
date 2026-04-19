package main

// OCR wrapper — delegates to services.OCRClassify which implements
// pure Go OCR + Python ddddocr fallback chain.
//
// This file provides a clean, dependency-free entry point for OCR.
// The actual OCR implementation is in services/webvpn.go.

import (
	"os"

	"personal-website/services"
)

// RecognizeCaptcha recognizes captcha text from an image file path.
// Tries pure Go OCR first, falls back to Python ddddocr if needed.
func RecognizeCaptcha(imagePath string) (string, error) {
	data, err := os.ReadFile(imagePath)
	if err != nil {
		return "", err
	}
	return services.OCRClassify(data)
}

// Recognize recognizes captcha text from raw image bytes.
func Recognize(imageData []byte) (string, error) {
	return services.OCRClassify(imageData)
}
