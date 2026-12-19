import AppKit
import CoreGraphics

guard CommandLine.arguments.count > 1 else {
    fputs("Usage: make_icon <output.icns>\n", stderr)
    exit(1)
}

let outPath = CommandLine.arguments[1]

func renderIconPNG(size: Int) -> Data {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: size,
        pixelsHigh: size,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    )!

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let ctx = NSGraphicsContext.current!.cgContext

    let s = CGFloat(size)
    let pad = s * 0.06
    let rect = CGRect(x: pad, y: pad, width: s - pad * 2, height: s - pad * 2)
    let radius = rect.width * 0.225
    let squircle = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)

    // Deep obsidian background gradient
    ctx.saveGState()
    ctx.addPath(squircle)
    ctx.clip()

    let colorSpace = CGColorSpaceCreateDeviceRGB()
    let bgColors = [
        CGColor(red: 0.05, green: 0.07, blue: 0.13, alpha: 1.0),
        CGColor(red: 0.02, green: 0.03, blue: 0.06, alpha: 1.0)
    ] as CFArray
    let bgGrad = CGGradient(colorsSpace: colorSpace, colors: bgColors, locations: [0.0, 1.0])!
    ctx.drawLinearGradient(bgGrad, start: CGPoint(x: 0, y: s), end: CGPoint(x: s, y: 0), options: [])

    // Ambient radial glow at top
    let glowColors = [
        CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 0.28),
        CGColor(red: 0.50, green: 0.55, blue: 0.97, alpha: 0.0)
    ] as CFArray
    let glowGrad = CGGradient(colorsSpace: colorSpace, colors: glowColors, locations: [0.0, 1.0])!
    ctx.drawRadialGradient(
        glowGrad,
        startCenter: CGPoint(x: s * 0.5, y: s * 0.72),
        startRadius: 0,
        endCenter: CGPoint(x: s * 0.5, y: s * 0.55),
        endRadius: s * 0.55,
        options: []
    )
    ctx.restoreGState()

    // Rim border
    ctx.addPath(squircle)
    ctx.setStrokeColor(CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 0.45))
    ctx.setLineWidth(max(1.0, s * 0.014))
    ctx.strokePath()

    // Faceted Prism "A" Emblem
    let leftLeg = CGMutablePath()
    leftLeg.move(to: CGPoint(x: s * 0.50, y: s * 0.77))
    leftLeg.addLine(to: CGPoint(x: s * 0.25, y: s * 0.24))
    leftLeg.addLine(to: CGPoint(x: s * 0.35, y: s * 0.24))
    leftLeg.addLine(to: CGPoint(x: s * 0.50, y: s * 0.58))
    leftLeg.closeSubpath()

    let rightLeg = CGMutablePath()
    rightLeg.move(to: CGPoint(x: s * 0.50, y: s * 0.77))
    rightLeg.addLine(to: CGPoint(x: s * 0.75, y: s * 0.24))
    rightLeg.addLine(to: CGPoint(x: s * 0.65, y: s * 0.24))
    rightLeg.addLine(to: CGPoint(x: s * 0.50, y: s * 0.58))
    rightLeg.closeSubpath()

    let crossbar = CGMutablePath()
    crossbar.move(to: CGPoint(x: s * 0.36, y: s * 0.40))
    crossbar.addLine(to: CGPoint(x: s * 0.64, y: s * 0.40))
    crossbar.addLine(to: CGPoint(x: s * 0.60, y: s * 0.33))
    crossbar.addLine(to: CGPoint(x: s * 0.40, y: s * 0.33))
    crossbar.closeSubpath()

    ctx.setFillColor(CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 1.0))
    ctx.addPath(leftLeg)
    ctx.fillPath()

    ctx.setFillColor(CGColor(red: 0.55, green: 0.62, blue: 0.98, alpha: 1.0))
    ctx.addPath(rightLeg)
    ctx.fillPath()

    ctx.setFillColor(CGColor(red: 0.92, green: 0.97, blue: 1.0, alpha: 0.95))
    ctx.addPath(crossbar)
    ctx.fillPath()

    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

func appendUInt32BE(_ data: inout Data, _ val: UInt32) {
    var be = val.bigEndian
    withUnsafeBytes(of: &be) { data.append(contentsOf: $0) }
}

let chunks: [(Int, String)] = [
    (16, "icp4"),
    (32, "ic11"),
    (32, "icp5"),
    (64, "ic12"),
    (128, "ic07"),
    (256, "ic13"),
    (256, "ic08"),
    (512, "ic14"),
    (512, "ic09"),
    (1024, "ic10")
]

var body = Data()
for (sz, tag) in chunks {
    let png = renderIconPNG(size: sz)
    body.append(contentsOf: tag.utf8)
    appendUInt32BE(&body, UInt32(8 + png.count))
    body.append(png)
}

var icns = Data("icns".utf8)
appendUInt32BE(&icns, UInt32(8 + body.count))
icns.append(body)

try icns.write(to: URL(fileURLWithPath: outPath))
