# Beginner's Guide: Wiring Your First Stepper Motor

## 🎯 Goal
Get ONE motor spinning first, then add the others. Baby steps!

---

## 📦 What You Need (For Motor 1)

**Grab these items:**
- [ ] 1x NEMA 17 stepper motor
- [ ] 1x A4988 driver (small green board)
- [ ] 1x Arduino
- [ ] 1x Breadboard
- [ ] 12V power supply
- [ ] Jumper wires (male-to-male)
- [ ] USB cable (Arduino to PC)

---

## 🔌 Step-by-Step Wiring (Motor 1 Only)

### **Step 1: Understand the A4988 Driver**

The A4988 is a small board with pins on both sides:

**Left Side (when USB port faces you):**
```
ENABLE  ← We'll connect this
MS1     ← Connect to GND
MS2     ← Connect to GND  
MS3     ← Connect to GND
RESET   ← Connect to SLEEP
SLEEP   ← Connect to RESET
STEP    ← Connect to Arduino Pin 2
DIR     ← Connect to Arduino Pin 5
```

**Right Side:**
```
VDD     ← Connect to Arduino 5V
GND     ← Connect to Arduino GND
1A      ← Motor wire 1
1B      ← Motor wire 2
2A      ← Motor wire 3
2B      ← Motor wire 4
GND     ← Connect to 12V GND
VMOT    ← Connect to 12V+
```

---

### **Step 2: Insert A4988 into Breadboard**

1. Place breadboard in front of you
2. Find the middle gap (runs down the center)
3. Insert A4988 so pins straddle the gap
4. Push down gently until seated

**Tip:** The A4988 should sit across the middle gap with pins on both sides

---

### **Step 3: Power Rails Setup**

Most breadboards have red (+) and blue (-) rails on the sides.

**Do this:**
1. Connect 12V+ wire to RED rail
2. Connect 12V- wire to BLUE rail
3. **DON'T PLUG IN 12V YET!**

---

### **Step 4: Connect Arduino to A4988 (Logic)**

Use jumper wires to connect:

| From Arduino | To A4988 Pin | Wire Color (suggested) |
|--------------|--------------|------------------------|
| Pin 2        | STEP         | Yellow                 |
| Pin 5        | DIR          | Orange                 |
| 5V           | VDD          | Red                    |
| GND          | GND (left)   | Black                  |

**How to connect:**
- One end of jumper wire into Arduino pin
- Other end into breadboard hole next to A4988 pin

---

### **Step 5: Connect A4988 Configuration Pins**

Use short jumper wires on the breadboard:

| A4988 Pin | Connect To   | Why                    |
|-----------|--------------|------------------------|
| MS1       | GND rail     | Full step mode         |
| MS2       | GND rail     | Full step mode         |
| MS3       | GND rail     | Full step mode         |
| RESET     | SLEEP        | Enable driver          |
| ENABLE    | GND rail     | Always enabled         |

**Tip:** RESET and SLEEP are next to each other - use a tiny jumper wire

---

### **Step 6: Connect 12V Power to A4988**

| From Power Rail | To A4988 Pin |
|-----------------|--------------|
| RED (+12V)      | VMOT         |
| BLUE (GND)      | GND (right)  |

**IMPORTANT:** 
- VMOT gets 12V (NOT VDD!)
- VDD already connected to Arduino 5V
- Both GND pins on A4988 must be connected

---

### **Step 7: Connect Motor to A4988**

Your NEMA 17 has 4 wires (usually: Black, Green, Red, Blue)

**Standard wiring:**
```
Motor Wire → A4988 Pin
----------    ---------
Black      → 1A
Green      → 1B
Red        → 2A
Blue       → 2B
```

**If your colors are different:**
- Just connect all 4 wires to 1A, 1B, 2A, 2B
- If motor spins backwards later, we'll swap wires

---

### **Step 8: Double-Check Everything**

**Before powering on, verify:**

✅ A4988 VDD connected to Arduino 5V (NOT 12V!)  
✅ A4988 VMOT connected to 12V+  
✅ All GNDs connected together (Arduino GND, 12V-, A4988 GND)  
✅ MS1, MS2, MS3 all connected to GND  
✅ RESET and SLEEP connected together  
✅ Motor 4 wires connected to 1A, 1B, 2A, 2B  

---

### **Step 9: Power Up!**

1. **First:** Plug Arduino USB into PC
2. **Then:** Plug in 12V power supply
3. **Look for:** A4988 should have a tiny LED (if it has one)

**If you see smoke or smell burning → UNPLUG IMMEDIATELY!**

---

## 🧪 Testing (After Arduino Code Upload)

### **Step 1: Install AccelStepper Library**

In Arduino IDE:
1. Go to: Sketch → Include Library → Manage Libraries
2. Search: "AccelStepper"
3. Install: "AccelStepper by Mike McCauley"

### **Step 2: Upload Code**

1. Open: `shadow_robot_arduino.ino`
2. Select: Tools → Board → Arduino Uno (or your board)
3. Select: Tools → Port → (your Arduino port)
4. Click: Upload button (→)

### **Step 3: Test Motor**

1. Open: Tools → Serial Monitor
2. Set baud rate: 115200
3. Type: `J0:200,J1:0,J2:0`
4. Press Enter

**Motor should move 200 steps!** 🎉

---

## 🔧 Troubleshooting

**Motor doesn't move:**
- Check ENABLE is connected to GND
- Verify RESET and SLEEP are connected together
- Make sure 12V power is plugged in

**Motor just vibrates:**
- Swap wires: Switch 1A with 1B (or 2A with 2B)

**Arduino keeps resetting:**
- Add 100µF capacitor between 12V+ and GND
- Check all grounds are connected

---

## ✅ Once Motor 1 Works...

**Then we add motors 2 and 3!**

Same process, just:
- Motor 2: STEP=Pin 3, DIR=Pin 6
- Motor 3: STEP=Pin 4, DIR=Pin 7

---

## 📸 Need Visual Help?

If you're stuck, I can:
1. Create a diagram image
2. Find YouTube tutorials for A4988 wiring
3. Walk through each connection one-by-one

**Just let me know what's confusing!** 🤝
