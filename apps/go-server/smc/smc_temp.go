//go:build darwin
// +build darwin

package smc

// #cgo LDFLAGS: -framework IOKit
// #include "smc.h"
// #include <stdlib.h>
import "C"
import (
	"fmt"
)

type TempReader struct {
	conn C.io_connect_t
}

// Open opens a connection to the SMC. Must be closed after use.
func Open() (*TempReader, error) {
	var conn C.io_connect_t
	ret := C.SMCOpen(&conn)
	if ret != 0 {
		return nil, fmt.Errorf("SMCOpen: %d", ret)
	}
	return &TempReader{conn: conn}, nil
}

// Close closes the SMC connection.
func (r *TempReader) Close() error {
	ret := C.SMCClose(r.conn)
	if ret != 0 {
		return fmt.Errorf("SMCClose: %d", ret)
	}
	return nil
}

// GetSoCTemperature returns the highest SOC temperature in Celsius.
// Returns 0 if unavailable.
func (r *TempReader) GetSoCTemperature() float64 {
	return float64(C.get_soc_temperature(r.conn))
}

// PrintAllTemps prints all discovered temperature sensors (for debugging).
func (r *TempReader) PrintAllTemps() {
	C.print_all_temps(r.conn)
}
