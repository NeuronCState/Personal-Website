// smc.h - Apple SMC reading interface
// Based on Apple's SMC tool and iStats

#ifndef SMC_H
#define SMC_H

#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/IOKitLib.h>

#define SMC_CMD_READ_KEYINFO  9
#define SMC_CMD_READ_KEY      5

typedef struct {
    char              key[5];
    uint32_t          dataSize;
    char              dataType[5];
    uint8_t           data[32];
} SMCVal_t;

typedef struct {
    uint32_t          key;
    SMCVal_t          keyInfo;
    uint8_t           result;
    uint8_t           status;
    uint8_t           data8;
    uint32_t          data32;
    uint8_t           bytes[32];
} SMCKeyData_t;

kern_return_t SMCOpen(io_connect_t *conn);
kern_return_t SMCClose(io_connect_t conn);
kern_return_t SMCReadKey(io_connect_t conn, const char *key, SMCVal_t *val);
float get_soc_temperature(io_connect_t conn);
void print_all_temps(io_connect_t conn);

#endif
