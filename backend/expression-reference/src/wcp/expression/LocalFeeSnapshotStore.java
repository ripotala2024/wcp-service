package wcp.expression;

import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFileAttributes;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Objects;
import java.util.Set;

import static java.nio.file.attribute.PosixFilePermission.*;
import static wcp.expression.FeePlanSnapshot.*;

/**
 * Offline content-addressed archive for an explicitly authorized private POSIX
 * directory on a local filesystem supporting hard links and directory fsync.
 * No overwrite, network, database, listing, deletion or publication authority.
 * Not an adversarial multi-tenant filesystem or a production retention policy.
 */
public final class LocalFeeSnapshotStore {
    private static final Set<PosixFilePermission> PRIVATE_DIR=Set.of(OWNER_READ,OWNER_WRITE,OWNER_EXECUTE);
    private static final Set<PosixFilePermission> PRIVATE_TEMP=Set.of(OWNER_READ,OWNER_WRITE);
    private static final Set<PosixFilePermission> PRIVATE_ARCHIVE=Set.of(OWNER_READ);
    private final Path dir;
    private final Object directoryKey;

    public enum Disposition { STORED, ALREADY_PRESENT }

    public LocalFeeSnapshotStore(Path directory)throws IOException {
        require(directory!=null&&directory.isAbsolute(),"SNAPSHOT_STORE_ABSOLUTE_DIRECTORY");
        dir=directory.normalize();
        require(dir.toRealPath().equals(dir),"SNAPSHOT_STORE_CANONICAL_DIRECTORY");
        require(Files.getFileAttributeView(dir,PosixFileAttributeView.class,LinkOption.NOFOLLOW_LINKS)!=null,
            "SNAPSHOT_STORE_POSIX_REQUIRED");
        PosixFileAttributes a=directoryAttributes();
        directoryKey=a.fileKey();
        require(directoryKey!=null,"SNAPSHOT_STORE_FILE_ID_REQUIRED");
    }
    private PosixFileAttributes directoryAttributes()throws IOException {
        require(dir.toRealPath().equals(dir),"SNAPSHOT_STORE_CANONICAL_DIRECTORY");
        var a=Files.readAttributes(dir,PosixFileAttributes.class,LinkOption.NOFOLLOW_LINKS);
        require(a.isDirectory()&&a.permissions().equals(PRIVATE_DIR),"SNAPSHOT_STORE_PRIVATE_DIRECTORY_REQUIRED");
        return a;
    }
    private void verifyDirectory()throws IOException {
        require(Objects.equals(directoryKey,directoryAttributes().fileKey()),"SNAPSHOT_STORE_DIRECTORY_CHANGED");
    }
    private Path path(String digest) {
        require(digest!=null&&digest.matches("[0-9a-f]{64}"),"SNAPSHOT_STORE_DIGEST_REQUIRED");
        return dir.resolve(digest+".wcp");
    }
    private static PosixFileAttributes archiveAttributes(Path file)throws IOException {
        var a=Files.readAttributes(file,PosixFileAttributes.class,LinkOption.NOFOLLOW_LINKS);
        require(a.isRegularFile()&&a.permissions().equals(PRIVATE_ARCHIVE)
            &&a.fileKey()!=null&&a.size()>0&&a.size()<=MAX_BYTES,"SNAPSHOT_STORE_INVALID_ARCHIVE");
        return a;
    }

    /** Return verified exact bytes, never trust a file name as proof of content. */
    public Artifact read(String expectedSha256)throws IOException {
        verifyDirectory();
        Path file=path(expectedSha256);
        PosixFileAttributes before=archiveAttributes(file);
        byte[] bytes;
        try(InputStream in=Files.newInputStream(file,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS)) {
            bytes=in.readNBytes(MAX_BYTES+1);
        }
        PosixFileAttributes after=archiveAttributes(file);
        require(before.size()==bytes.length&&after.size()==bytes.length
            &&Objects.equals(before.fileKey(),after.fileKey())
            &&before.lastModifiedTime().equals(after.lastModifiedTime()),"SNAPSHOT_STORE_ARCHIVE_CHANGED");
        verifyDirectory();
        return fromBytes(bytes,expectedSha256);
    }

    /**
     * Write complete private temp bytes, fsync, then publish with an atomic
     * create-link that never replaces an existing name. Existing digest files
     * are fully verified; mismatched bytes or permissions fail closed.
     */
    public Disposition put(Artifact artifact)throws IOException {
        require(artifact!=null,"SNAPSHOT_STORE_ARTIFACT_REQUIRED");
        byte[] bytes=verifiedBytes(artifact,artifact.sha256());
        verifyDirectory();
        Path target=path(artifact.sha256());
        Path tmp=Files.createTempFile(dir,".fee-snapshot-",".tmp",PosixFilePermissions.asFileAttribute(PRIVATE_TEMP));
        Disposition disposition;
        try {
            try(FileChannel out=FileChannel.open(tmp,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)) {
                ByteBuffer buf=ByteBuffer.wrap(bytes);
                while(buf.hasRemaining())out.write(buf);
                Files.setPosixFilePermissions(tmp,PRIVATE_ARCHIVE);
                out.force(true);
            }
            verifyDirectory();
            try {
                Files.createLink(target,tmp);
                disposition=Disposition.STORED;
            }catch(FileAlreadyExistsException ex){
                disposition=Disposition.ALREADY_PRESENT;
            }
            require(read(artifact.sha256()).equals(artifact),"SNAPSHOT_STORE_CONTENT_CONFLICT");
        }finally{
            Files.deleteIfExists(tmp);
        }
        verifyDirectory();
        // Unsupported durability primitives are errors; no fallback to
        // non-atomic rename/replacement. A retry verifies an existing artifact.
        try(FileChannel parent=FileChannel.open(dir,StandardOpenOption.READ)){parent.force(true);}
        verifyDirectory();
        return disposition;
    }

    private static void require(boolean b,String code){if(!b)throw new IllegalArgumentException(code);}
}
