import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SmartImage } from '@/components/ui/SmartImage';
import { Plus, Search, CreditCard as Edit, Trash2, Eye, Calendar, Loader as Loader2, Image } from 'lucide-react';
import { BlogForm } from './BlogForm';
import { useBlogPosts } from '@/hooks/useBlogPosts';
import { useToast } from '@/hooks/use-toast';

export function BlogManager() {
  const [searchTerm, setSearchTerm] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingPost, setEditingPost] = useState<any>(null);
  const { blogPosts, loading, error, deleteBlogPost } = useBlogPosts();

  // Titles and categories are nullable in D1, and a list column can arrive as
  // JSON text, so nothing here may assume a field is populated.
  const filteredPosts = blogPosts.filter(post =>
    (post.title ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (post.category ?? '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const { toast } = useToast();

  const handleDelete = async (post: any) => {
    if (!window.confirm(`Are you sure you want to delete "${post.title}"? This action cannot be undone.`)) {
      return;
    }

    try {
      // Through the hook so Worker mode uses DELETE /admin/rows/blog_posts;
      // a direct supabase call is a null client on staging.
      await deleteBlogPost(post.id);

      toast({
        title: 'Success',
        description: `Blog post "${post.title}" has been deleted successfully.`,
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: `Error deleting blog post: ${error.message}`,
        variant: 'destructive',
      });
      console.error('Delete error:', error);
    }
  };

  if (showForm) {
    return (
      <BlogForm
        post={editingPost}
        onClose={() => {
          setShowForm(false);
          setEditingPost(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Blog</h1>
          <p className="mt-2 text-gray-600">Manage your blog posts and content</p>
        </div>
        <Button 
          className="flex items-center gap-2"
          onClick={() => setShowForm(true)}
        >
          <Plus className="h-4 w-4" />
          New Post
        </Button>
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="p-6">
          <div className="flex gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search blog posts..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading blog posts...</span>
        </div>
      )}

      {error && (
        <Card>
          <CardContent className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </CardContent>
        </Card>
      )}

      {/* Blog Posts */}
      {!loading && !error && (
        <div className="space-y-4">
        {filteredPosts.map((post) => (
          <Card key={post.id}>
            <CardContent className="p-6">
              <div className="flex gap-6">
                <div className="w-32 h-24 bg-gray-200 rounded-lg flex-shrink-0 overflow-hidden">
                  {post.featured_image_url ? (
                    <SmartImage
                      src={post.featured_image_url}
                      alt={post.title}
                      className="w-full h-full object-cover"
                      width={256}
                      height={192}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Image className="h-8 w-8 text-gray-400" />
                    </div>
                  )}
                </div>

                <div className="flex-1">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">{post.title}</h3>
                      <p className="text-gray-600 mt-1">{post.excerpt}</p>
                    </div>
                    <Badge variant={post.status === 'Published' ? 'default' : 'secondary'}>
                      {post.status}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center gap-4 text-sm text-gray-500 mt-4">
                    <span>By {post.author}</span>
                    <div className="flex items-center">
                      <Calendar className="h-4 w-4 mr-1" />
                      {post.publish_date ? new Date(post.publish_date).toLocaleDateString() : '—'}
                    </div>
                    <Badge variant="outline">{post.category}</Badge>
                    {post.is_featured && (
                      <Badge className="bg-amber-100 text-amber-800">Featured</Badge>
                    )}
                  </div>
                  
                  <div className="flex flex-wrap gap-2 mt-2">
                    {Array.isArray(post.tags) && post.tags.map((tag: string) => (
                      <Badge key={tag} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  
                  <div className="flex gap-2 mt-4">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingPost(post);
                        setShowForm(true);
                      }}
                    >
                      <Edit className="h-4 w-4 mr-1" />
                      Edit
                    </Button>
                    <Button variant="outline" size="sm">
                      <Eye className="h-4 w-4 mr-1" />
                      Preview
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => handleDelete(post)}
                    >
                      <Trash2 className="h-4 w-4 mr-1" />
                      Delete
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
        </div>
      )}

      {!loading && !error && filteredPosts.length === 0 && (
        <Card>
          <CardContent className="p-12 text-center">
            <h3 className="text-lg font-medium text-gray-900 mb-2">No blog posts found</h3>
            <p className="text-gray-600 mb-4">
              {searchTerm ? 'Try adjusting your search terms.' : 'Get started by creating your first blog post.'}
            </p>
            <Button onClick={() => setShowForm(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Create First Post
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
