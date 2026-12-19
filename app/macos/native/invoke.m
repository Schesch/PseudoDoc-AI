#import <AppKit/AppKit.h>
// Nur synthetische Eingaben. Das allgemeine System-Pasteboard wird hier nicht beschrieben.
int main(int argc, const char *argv[]) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        NSPasteboard *board = [NSPasteboard pasteboardWithUniqueName];
        NSMutableArray *files=[NSMutableArray array];
        for(int i=2;i<argc;i++) [files addObject:[NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[i]]]];
        if (![board writeObjects:files]) return 3;
        BOOL ok=NSPerformService([NSString stringWithUTF8String:argv[1]],board);
        [NSThread sleepForTimeInterval:3.0];
        [board releaseGlobally];
        return ok ? 0 : 1;
    }
}
