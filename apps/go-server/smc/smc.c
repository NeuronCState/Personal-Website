// smc.c - Apple SMC reading implementation (comprehensive scanner)

#include "smc.h"
#include <string.h>
#include <stdio.h>

static kern_return_t SMCCall(io_connect_t conn, int index, SMCKeyData_t *input, SMCKeyData_t *output) {
    size_t szIn = sizeof(SMCKeyData_t);
    size_t szOut = sizeof(SMCKeyData_t);
    return IOConnectCallStructMethod(conn, index, input, szIn, output, &szOut);
}

static uint32_t strtoul_four(char *str) {
    uint32_t val = 0;
    for (int i = 0; i < 4; i++) {
        val = (val << 8) | (unsigned char)str[i];
    }
    return val;
}

kern_return_t SMCOpen(io_connect_t *conn) {
    kern_return_t result;
    mach_port_t masterPort;
    io_iterator_t iterator;
    io_object_t device;

    result = IOMasterPort(MACH_PORT_NULL, &masterPort);
    if (result != kIOReturnSuccess) return result;

    CFMutableDictionaryRef match = IOServiceMatching("AppleSMC");
    result = IOServiceGetMatchingServices(masterPort, match, &iterator);
    if (result != kIOReturnSuccess) return result;

    device = IOIteratorNext(iterator);
    IOObjectRelease(iterator);
    if (device == 0) return kIOReturnNotFound;

    result = IOServiceOpen(device, mach_task_self(), 0, conn);
    IOObjectRelease(device);
    return result;
}

kern_return_t SMCClose(io_connect_t conn) {
    return IOServiceClose(conn);
}

kern_return_t SMCReadKey(io_connect_t conn, const char *key, SMCVal_t *val) {
    kern_return_t result;
    SMCKeyData_t input;
    SMCKeyData_t output;
    memset(val, 0, sizeof(SMCVal_t));
    memset(&input, 0, sizeof(input));
    memset(&output, 0, sizeof(output));

    input.key = strtoul_four((char *)key);
    input.data8 = SMC_CMD_READ_KEYINFO;

    result = SMCCall(conn, 2, &input, &output);
    if (result != kIOReturnSuccess) return result;

    val->dataSize = output.keyInfo.dataSize;
    memcpy(val->dataType, output.keyInfo.dataType, 4);

    memset(&input, 0, sizeof(input));
    memset(&output, 0, sizeof(output));
    input.key = strtoul_four((char *)key);
    input.data8 = SMC_CMD_READ_KEY;

    result = SMCCall(conn, 2, &input, &output);
    if (result != kIOReturnSuccess) return result;

    memcpy(val->data, output.bytes, val->dataSize);
    return kIOReturnSuccess;
}

// Convert SMC bytes to temperature based on data type
static float bytes_to_temp(SMCVal_t *val) {
    if (val->dataSize == 0) return 0.0f;
    
    // sp78: signed 7.7 fixed point (most common for temps)
    if (strncmp(val->dataType, "sp78", 4) == 0 && val->dataSize >= 2) {
        int16_t t = (int16_t)((uint8_t)val->data[0] << 8 | (uint8_t)val->data[1]);
        return t / 256.0f;
    }
    // flt: IEEE float
    if (strncmp(val->dataType, "flt ", 4) == 0 && val->dataSize >= 4) {
        float f;
        memcpy(&f, val->data, 4);
        return f;
    }
    // fpe2: unsigned 14.2 fixed point
    if (strncmp(val->dataType, "fpe2", 4) == 0 && val->dataSize >= 2) {
        uint16_t t = (uint16_t)((uint8_t)val->data[0] << 8 | (uint8_t)val->data[1]);
        return t / 4.0f;
    }
    // si8: signed 8-bit int
    if (strncmp(val->dataType, "si8", 3) == 0 && val->dataSize >= 1) {
        return (float)(int8_t)val->data[0];
    }
    // ui8: unsigned 8-bit int
    if (strncmp(val->dataType, "ui8", 3) == 0 && val->dataSize >= 1) {
        return (float)val->data[0];
    }
    
    // Raw bytes as fallback (for 2-byte data)
    if (val->dataSize >= 2) {
        int16_t t = (int16_t)((uint8_t)val->data[0] << 8 | (uint8_t)val->data[1]);
        if (t != 0) return t / 256.0f;
    }
    
    return 0.0f;
}

// Comprehensive temperature key list for Apple Silicon M4
static const char *temp_keys[] = {
    // CPU / Core / Die
    "Tc0c", "TC0P", "TC0D", "TC0E", "TC0F", "TC0G", "TC0H", "TC0J", "TC0P",
    "TC1C", "TC2C", "TC3C", "TC4C", "TC5C", "TC6C", "TC7C", "TC8C",
    "TC1c", "TC2c", "TC3c", "TC4c", "TC5c", "TC6c", "TC7c", "TC8c",
    "TC0D", "TC1D", "TC2D", "TC3D", "TC4D", "TC5D", "TC6D", "TC7D", "TC8D",
    "TCGC", "TCGc", "TCPG",
    "TCXc", "TCXC",
    "TCSA", "TCSc", "TCSC",
    "Tpcp", "Tp09", "Tp0T", "Tp1T", "Tp2T",
    // GPU
    "TG0P", "TG0D", "TG0H", "TG1D", "TG1H", "TG2D", "TG2H",
    // ANE / Neural Engine
    "TN0D", "TN1D", "TN2D",
    // Battery / Charger
    "TB0T", "TB1T", "TB2T", "TB3T",
    // Ambient / Misc
    "TA0P", "TA1P", "TA2P", "TA0S", "TA1S", "TA2S",
    "Th0P", "Th1H", "Th2H", "Th3H",
    "Tl0P", "Tl1P", "Tl2P",
    "Ts0P", "Ts1P", "TsBS", "Ts2P",
    "Tb0P",
    "Tp09", "Tp0T", "Tp1T",
    "TX0P", "TX1P", "TX2P",
    // Memory / Storage
    "Tm0P", "Tm1P", "Tm2P",
    "TH0P", "TH1P", "TH2P",
    // LCD
    "TL0P", "TL1P", "TL2P",
    // Power / SoC
    "TpaP", "TcaP", "TpcP",
    "VD0R", "VD1R",  // DRAM temp?
    // More keys
    "Tcpu", "Tcap", "Ts2P",
    // Intel Mac keys (for compatibility)
    "CPU0", "CPU1", "CPU2", "CPU3", "CPU4", "CPU5", "CPU6", "CPU7",
    "C0Ac", "C1Ac", "C2Ac", "C3Ac",
    "C0Al", "C1Al", "C2Al", "C3Al",
    NULL
};

// Scan all temperature keys and return the highest valid reading
float get_soc_temperature(io_connect_t conn) {
    float max_temp = 0.0f;
    int found_count = 0;
    
    for (int i = 0; temp_keys[i] != NULL; i++) {
        SMCVal_t val;
        kern_return_t result = SMCReadKey(conn, temp_keys[i], &val);
        
        if (result == kIOReturnSuccess && val.dataSize > 0) {
            float t = bytes_to_temp(&val);
            
            // Sanity check: reasonable temperature range
            if (t > 10.0f && t < 120.0f) {
                found_count++;
                if (t > max_temp) max_temp = t;
            }
        }
    }
    
    return max_temp;
}

// Debug: print all found temperature sensors
void print_all_temps(io_connect_t conn) {
    printf("Scanning SMC temperature keys...\n");
    
    for (int i = 0; temp_keys[i] != NULL; i++) {
        SMCVal_t val;
        kern_return_t result = SMCReadKey(conn, temp_keys[i], &val);
        
        if (result == kIOReturnSuccess && val.dataSize > 0) {
            float t = bytes_to_temp(&val);
            
            if (t > 0.1f && t < 150.0f) {
                printf("%s: %.1f°C (type=%.4s, size=%d)\n", 
                       temp_keys[i], t, val.dataType, val.dataSize);
            }
        }
    }
}
