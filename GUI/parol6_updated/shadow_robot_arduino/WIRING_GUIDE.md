# PAROL6 Shadow Robot - Wiring Guide

## 🔌 Complete Wiring Diagram

### Power Supply Setup
```
12V Power Supply
├─ 12V+ → All A4988 VMOT pins
├─ 12V- → All A4988 GND pins (motor power)
└─ Add 100µF capacitor between 12V+ and 12V- (near drivers)
```

### Arduino to A4988 Drivers

#### Motor 1 (Base) - Driver 1
```
Arduino Pin → A4988 Pin
-----------    ----------
Pin 2       → STEP
Pin 5       → DIR
Pin 8       → ENABLE (or connect ENABLE to GND)
5V          → VDD
GND         → GND (logic ground)
```

#### Motor 2 (Shoulder) - Driver 2
```
Arduino Pin → A4988 Pin
-----------    ----------
Pin 3       → STEP
Pin 6       → DIR
Pin 8       → ENABLE (shared)
5V          → VDD
GND         → GND
```

#### Motor 3 (Elbow) - Driver 3
```
Arduino Pin → A4988 Pin
-----------    ----------
Pin 4       → STEP
Pin 7       → DIR
Pin 8       → ENABLE (shared)
5V          → VDD
GND         → GND
```

### A4988 Configuration Pins (Each Driver)
```
A4988 Pin → Connection
---------    ----------
MS1       → GND (full step mode)
MS2       → GND
MS3       → GND
RESET     → SLEEP (connect these two together)
```

### NEMA 17 to A4988 (Each Motor)
```
Motor Wire → A4988 Pin
----------    ----------
Coil A1   → 1A
Coil A2   → 1B
Coil B1   → 2A
Coil B2   → 2B
```

**Note:** If motor spins backwards, swap either A coil (1A↔1B) or B coil (2A↔2B)

---

## 🛠️ Breadboard Layout

### Recommended Setup:
```
[12V Power Supply]
       ↓
[Breadboard Power Rails]
       ↓
[A4988 #1] [A4988 #2] [A4988 #3]
    ↓          ↓          ↓
[Motor 1]  [Motor 2]  [Motor 3]
```

### Common Ground:
- Arduino GND
- 12V Power Supply GND  
- All A4988 GND pins
**All must be connected together!**

---

## ⚠️ IMPORTANT Safety Notes

1. **NEVER disconnect motors while powered!**
   - Always turn off 12V supply before unplugging motors
   - Can damage A4988 drivers

2. **Check polarity!**
   - 12V+ to VMOT (not VDD!)
   - VDD gets 5V from Arduino

3. **Add capacitor!**
   - 100µF electrolytic capacitor
   - Between 12V+ and GND near drivers
   - Prevents voltage spikes

4. **Current limiting:**
   - Adjust A4988 potentiometer if motors get too hot
   - NEMA 17 typically: 0.4-0.8A
   - Use multimeter to set Vref (see A4988 datasheet)

---

## 🧪 Testing Procedure

### Step 1: Power Test (No Motors)
1. Connect 12V supply to breadboard
2. Measure voltage at VMOT pins (should be ~12V)
3. Connect Arduino USB
4. Measure VDD pins (should be ~5V)

### Step 2: Single Motor Test
1. Connect Motor 1 only
2. Upload Arduino code
3. Open Serial Monitor (115200 baud)
4. Send: `J0:200,J1:0,J2:0`
5. Motor 1 should move!

### Step 3: All Motors Test
1. Connect all 3 motors
2. Send: `J0:200,J1:200,J2:200`
3. All motors should move!

---

## 🔧 Troubleshooting

**Motor doesn't move:**
- Check ENABLE pin (should be LOW or connected to GND)
- Verify RESET and SLEEP are connected together
- Check motor wiring (4 wires connected?)

**Motor vibrates but doesn't turn:**
- Swap one coil pair (1A↔1B or 2A↔2B)
- Check MS1/MS2/MS3 are all GND

**Motor gets hot:**
- Normal for steppers when holding position
- If too hot: adjust Vref on A4988 (lower current)

**Arduino resets when motors move:**
- Add capacitor to 12V supply
- Check common ground connection
