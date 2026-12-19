#import <AppKit/AppKit.h>
// Nur im lokalen Dienstetest nach eigener Dateiablage. Keine Pfade oder Inhalte protokollieren.
int main(void){
 @autoreleasepool {
   NSArray *files=[NSPasteboard.generalPasteboard readObjectsForClasses:@[[NSURL class]] options:@{NSPasteboardURLReadingFileURLsOnlyKey:@YES}];
   printf("%lu\n",(unsigned long)files.count);
 }
 return 0;
}
