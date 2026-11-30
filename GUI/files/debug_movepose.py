import numpy as np
Joint_limits_degree =[[-123.046875,123.046875], [-145.0088,-3.375], [107.866,287.8675], [-105.46975,105.46975], [-90,90], [0,360]] 

# in radians
Joint_limits_radian = []
for limits in Joint_limits_degree:
    radian_limits = [np.deg2rad(angle) for angle in limits]
    Joint_limits_radian.append(radian_limits)

print(Joint_limits_radian)

[
    [-2.147573103039898, 2.147573103039898], 
    [-2.5308810043659533, -0.05890486225480862], 
    [1.8826168509562036, 5.024235684484776], 
    [-1.8407943987552895, 1.8407943987552895],
    [-1.5707963267948966, 1.5707963267948966],
    [0.0, 6.283185307179586]
]